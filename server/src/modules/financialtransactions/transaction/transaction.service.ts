import prisma from '../../../config/prisma.js';
import type { Prisma, Transaction, Payment, Currency } from '@prisma/client';
import { TransactionValidation } from '../../../validation/index.js';
import type { CreateTransactionSchema } from '../../../validation/financialtransactions/transactions.validation.js';
import { TransactionStatus, PaymentStatus } from '@prisma/client';
import { ConflictError, NotFoundError } from '../../../middlewares/errorHandler.js';
import { PaymentUtils } from '../index.js';
import { PrismaClient } from '@prisma/client';
import { PromoUsageService } from '../../promocode/index.js';


type TransactionCreateInput = Prisma.TransactionCreateInput;

type DeliveryFeeBooking = {
    id: string;
    customBookingId: string;
    deliveryFee: Prisma.Decimal;
    currency: { toString(): string } | string;
    pickupTripType?: { toString(): string } | string | null;
    profile: { userId: string };
};

/**
 * The delivery fee is paid to an external provider, so it is recorded as its
 * own DELIVERY expense. The bookingId is unique, making this idempotent even
 * if a payment status is synced more than once.
 */
const recordDeliveryFeeExpense = async (
    db: Prisma.TransactionClient,
    booking: DeliveryFeeBooking
) => {
    const amount = PaymentUtils.toMinorUnit(booking.deliveryFee.toNumber());
    if (amount <= 0) return;

    const now = new Date();
    const expenseDate = new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate()
    ));
    const tripType = booking.pickupTripType?.toString();
    const description = `Delivery fee (${tripType ?? 'SINGLE_TRIP'}) for booking ${booking.customBookingId}`;
    const currency = booking.currency.toString() as Currency;

    await db.expense.upsert({
        where: { bookingId: booking.id },
        create: {
            description,
            amount,
            currency,
            category: 'DELIVERY',
            expenseDate,
            createdById: booking.profile.userId,
            bookingId: booking.id,
        },
        update: {
            description,
            amount,
            currency,
        },
    });
};

const paymentToTransactionMap: Record<PaymentStatus, TransactionStatus | null> = {
    INITIATED: TransactionStatus.PENDING,
    PENDING: TransactionStatus.PENDING,
    PENDING_VERIFICATION: TransactionStatus.PENDING,
    REJECTED: TransactionStatus.PENDING,
    SUCCESS: TransactionStatus.SUCCESS,
    FAILED: TransactionStatus.FAILED,
    REVERSED: TransactionStatus.REFUNDED,
    EXPIRED: TransactionStatus.CANCELLED,
    ABANDONED: TransactionStatus.CANCELLED,
    REFUNDED: TransactionStatus.REFUNDED,
    PARTIALLY_REFUNDED: TransactionStatus.PARTIALLY_REFUNDED,
};

export class TransactionService {
    async createTransaction(payload: CreateTransactionSchema, db: Prisma.TransactionClient | PrismaClient = prisma
    ): Promise<Transaction> {
        const validatedData = TransactionValidation.createtransactionSchema.parse(payload);
        const booking = await db.booking.findUnique({
            where: { id: validatedData.bookingId },
        });

        if (!booking) {
            throw new NotFoundError('Booking not found!');
        }

        const existing = await db.transaction.findFirst({
            where: {
                bookingId: validatedData.bookingId,
                status: 'PENDING',
            },
            include: {
                payment: true,
            },
        });

        const paidAmount = booking.finalAmount ? booking.finalAmount : booking.totalAmount;
        const expectedMinor = PaymentUtils.toMinorUnit(paidAmount.toNumber());

        if (existing) {
            // A pending transaction has no payments yet, so its expected amount
            // must follow the booking's latest pricing snapshot (which includes
            // the delivery fee resolved from the booking address).
            if (existing.payment.length === 0 && existing.paidAmount !== expectedMinor) {
                return db.transaction.update({
                    where: { id: existing.id },
                    data: { paidAmount: expectedMinor },
                });
            }
            return existing;
        }

        const data: TransactionCreateInput = {
            booking: {
                connect: { id: booking.id },
            },
            userId: validatedData.userId,
            paidAmount: expectedMinor,
            transactionRef: PaymentUtils.generateTransactionRef(),
        };

        return db.transaction.create({ data });

    }

    async syncTransaction(
        payment: Payment,
        db: Prisma.TransactionClient | PrismaClient = prisma
    ) {
        const fullPayment = await db.payment.findUnique({
            where: { id: payment.id },
            include: {
                transaction: true,
            },
        });

        if (!fullPayment) return;

        const transactionStatus = paymentToTransactionMap[payment.status];

        if (!transactionStatus) return;

        const updatedTransaction = await db.transaction.update({
            where: { id: fullPayment.transactionId },
            data: {
                status: transactionStatus,
                paidAt:
                    transactionStatus === TransactionStatus.SUCCESS
                        ? fullPayment.paidAt ?? new Date()
                        : fullPayment.paidAt ?? null,
            },
        });

        if (transactionStatus === TransactionStatus.SUCCESS) {
            await prisma.$transaction(async (tx) => {
                const booking = await tx.booking.update({
                    where: { id: fullPayment.transaction.bookingId },
                    data: {
                        status: 'CONFIRMED',
                    },
                    include: { profile: true }
                });
                // implement promousage

                if (booking.promoCodeId) {
                    const promo = await tx.promoCode.findUnique({ where: { id: booking.promoCodeId } });
                    if (!promo) throw new NotFoundError('Promo not found');

                    if (promo.usageLimit !== null && promo.timesUsed >= promo.usageLimit) {
                        throw new ConflictError('Promo usage limit reached');
                    }

                    const usage = await tx.promoUsage.findFirst({ where: { promoCodeId: promo.id, userId: booking.profile.userId } });
                    if (promo.perUserLimit !== null && (usage?.timesUsed ?? 0) >= promo.perUserLimit) {
                        throw new ConflictError('User promo code usage limit reached');
                    }

                    await tx.promoCode.update({ where: { id: promo.id }, data: { timesUsed: { increment: 1 } } });
                    await PromoUsageService.incrementUsage(tx, booking.profile.userId, promo.id);
                }

                await recordDeliveryFeeExpense(tx, booking);
            });
        }

        if (
            transactionStatus === TransactionStatus.FAILED ||
            transactionStatus === TransactionStatus.CANCELLED ||
            transactionStatus === TransactionStatus.PENDING
        ) {
            await db.booking.update({
                where: { id: fullPayment.transaction.bookingId },
                data: {
                    status: 'PENDING',
                },
            });
        }

        if (
            transactionStatus === TransactionStatus.REFUNDED ||
            transactionStatus === TransactionStatus.PARTIALLY_REFUNDED
        ) {
            if (transactionStatus === TransactionStatus.REFUNDED) {
                await db.booking.update({
                    where: { id: fullPayment.transaction.bookingId },
                    data: {
                        status: 'CANCELLED',
                    },
                });
            }

            // Business rule: keep the recorded delivery cost unless the refund
            // explicitly states that the delivery fee was returned to the client.
            if (fullPayment.deliveryFeeReturned) {
                await db.expense.deleteMany({
                    where: {
                        bookingId: fullPayment.transaction.bookingId,
                        category: 'DELIVERY',
                    },
                });
            }
        }

        return updatedTransaction;
    }

    async getTransactionByBookingId(bookingId: string) {

    }

    async listTransactionsByStatus(status: TransactionStatus) {

    }
}