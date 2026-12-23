import prisma from '../../../config/prisma.js';
import type { Prisma, Payment, PaymentEvent, Transaction } from '@prisma/client';
import { PaymentValidation } from '../../../validation/index.js';
import type { InitializePaymentSchema, InitiatePaymentSchema, CreatePaymentEventSchema, UpdatePaymentSchema } from '../../../validation/financialtransactions/payment.validation.js';
import type { UpdatePaymentFromWebhookSchema } from '../../../validation/financialtransactions/webhook.validation.js';
import { BadRequest, NotFoundError, ServiceUnavailableError } from '../../../middlewares/errorHandler.js';
import { TransactionService } from '../transaction/transaction.service.js';
import { OpayService } from '../paymentProviders/opay.service.js';
import config from '../../../config/config.js';
import { ProfileService } from '../../common/index.js';
import { BookingService } from '../../booking/index.js';
import { PrismaClient, PaymentStatus } from '@prisma/client';
import { PaymentUtils } from '../index.js';


type TransactionWhereUniqueInput = Prisma.TransactionWhereUniqueInput;
type PaymentCreateInput = Prisma.PaymentCreateInput;
type PaymentEventCreateInput = Prisma.PaymentEventCreateInput
type PaymentUpdateInput = Prisma.PaymentUpdateInput;

const WEBHOOK_URL_FOR_OPAY = config.WEBHOOK_URL_FOR_OPAY;
const PAYMENT_REDIRECT_URL = config.PAYMENT_REDIRECT_URL;

const opayService = new OpayService();

const REFUND_STATUSES: PaymentStatus[] = [
  PaymentStatus.REFUNDED,
  PaymentStatus.PARTIALLY_REFUNDED,
  PaymentStatus.REVERSED,
];

const buildRefundUpdate = (
  payment: { amount: number },
  payload: {
    status?: PaymentStatus | undefined;
    refundedAmount?: number | undefined;
    refundedAt?: Date | undefined;
    deliveryFeeReturned?: boolean | undefined;
  }
): Prisma.PaymentUpdateInput => {
  const isRefund = payload.status ? REFUND_STATUSES.includes(payload.status) : false;
  return {
    ...(payload.refundedAmount !== undefined && {
      refundedAmount: payload.refundedAmount,
    }),
    ...(isRefund && payload.refundedAmount === undefined && {
      refundedAmount:
        payload.status === PaymentStatus.PARTIALLY_REFUNDED ? 0 : payment.amount,
    }),
    ...(payload.refundedAt !== undefined && { refundedAt: payload.refundedAt }),
    ...(isRefund && payload.refundedAt === undefined && { refundedAt: new Date() }),
    ...(payload.deliveryFeeReturned !== undefined && {
      deliveryFeeReturned: payload.deliveryFeeReturned,
    }),
  };
};

export class PaymentService {
  private get transactionService(): TransactionService {
    return new TransactionService();
  }

  async initiatePayment(payload: InitiatePaymentSchema) {
    return prisma.$transaction(async (tx) => {
      const transaction = await this.transactionService.createTransaction(
        {
          bookingId: payload.bookingId,
          userId: payload.userId,
        },
        tx
      );

      const { bookingId, userId, ...paymentPayload } = payload;

      const profile = await ProfileService.getActiveProfile({ userId });
      const booking = await BookingService.getBooking({ id: bookingId });
      const expectedAmount = Number(booking.finalAmount);

      if (payload.amount !== expectedAmount) {
        throw new Error(`The amount entered is less ${payload.amount} is less than ${expectedAmount}`);
      }

      const customerName = `${profile?.user.firstName} ${profile?.user.lastName}`;

      switch (payload.provider) {
        case 'OPAY': {
          return await this.handleOpayPayment(
            paymentPayload,
            transaction,
            profile,
            booking,
            customerName,
            tx
          );
        }

        case 'INTERNAL': {
          if (paymentPayload.channel === 'CASH') {
            return await this.handleCashPayment(
              paymentPayload,
              transaction,
              tx
            );
          }
          if (paymentPayload.channel === 'BANK_TRANSFER') {
            return await this.handleOtherBankTransfers(
              paymentPayload,
              transaction,
              tx
            );
          }
        }

        default:
          throw new BadRequest(
            `${payload.provider} is not currently supported.`
          );
      }
    });
  }

  async getPaymentById(paymentId: string) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        transaction: true
      }
    });

    if (!payment) {
      throw new NotFoundError('This payment can not be found');
    };

    return payment;
  }

  async getPaymentByTransactionId(transactionId: string) {

  }

  async getPaymentByProviderRef(providerRef: string) {

  }

  async getPaymentStatusByBookingId(bookingId: string) {

  }

  async getPaymentEvents(providerRef: string) {

  }

  /*async listPaymentsByUser(userId?: string, paymentId: string) {

  }*/

  async listAllPayment() {

  }

  async getPaymentTimeline(transactionId: string) {

  }

  async createPaymentEvent(
    payload: CreatePaymentEventSchema
  ): Promise<PaymentEvent> {

    const providerRef = payload.providerRef;
    const eventType = payload.eventType;

    return await prisma.$transaction(async (tx) => {

      try {
        const data: PaymentEventCreateInput = {
          provider: payload.provider,
          eventType,
          payload: payload,
          processed: false,
          ...(providerRef ? { providerRef } : {}),
          ...(payload.signature ? { signature: payload.signature } : {}),
        };

        const event = await tx.paymentEvent.create({ data });

        return event;
      } catch (error: any) {

        // 2. If duplicate (race condition / webhook retry), fetch existing
        const whereClause: any = { eventType };
        if (providerRef !== undefined) whereClause.providerRef = providerRef;

        const existing = await tx.paymentEvent.findFirst({
          where: whereClause,
        });

        if (existing) {
          return existing;
        }

        throw error;
      }
    });
  }

  async updatePaymentStatusForWebhookServices(
    payload: UpdatePaymentFromWebhookSchema
  ): Promise<Payment> {

    return await prisma.$transaction(async (tx) => {

      const payment = await tx.payment.findFirst({
        where: {
          providerRef: payload.providerRef,
        },
        include: {
          transaction: {
            include: {
              booking: true,
            },
          },
        },
      });

      if (!payment) {
        throw new NotFoundError('Payment not found');
      }

      if (payment.status === 'SUCCESS' && !REFUND_STATUSES.includes(payload.status)) {
        return payment;
      }

      const updatedPayment = await tx.payment.update({
        where: {
          id: payment.id,
        },
        data: {
          status: payload.status,
          ...buildRefundUpdate(payment, payload),

          ...(payload.channel && {
            channel: payload.channel,
          }),

          ...(payload.paidAt && {
            paidAt: payload.paidAt,
          }),

          ...(payload.authorization && {
            authorization: payload.authorization,
          }),
        },
      });

      await this.transactionService.syncTransaction(updatedPayment, tx);

      return updatedPayment;
    });
  }


  async createPayment(
    payload: InitializePaymentSchema,
    where: TransactionWhereUniqueInput,
    db: Prisma.TransactionClient | PrismaClient = prisma
  ): Promise<Payment> {
    const validatedData =
      PaymentValidation.initializePaymentSchema.parse(payload);

    const transaction = await db.transaction.findUnique({
      where,
    });

    if (!transaction) {
      throw new NotFoundError('Transaction not found');
    }

    if (validatedData.providerRef) {
      const existingPayment = await db.payment.findUnique({
        where: {
          providerRef: validatedData.providerRef,
        },
      });

      if (existingPayment) {
        return existingPayment;
      }
    }

    const data: PaymentCreateInput = {
      provider: validatedData.provider,
      status: validatedData.status,
      amount: validatedData.amount,
      currency: validatedData.currency,

      transaction: {
        connect: {
          id: transaction.id,
        },
      },
    };

    if (validatedData.bankDetails) {
      data.senderBankName = validatedData.bankDetails.senderBankName;
      data.senderAccountName = validatedData.bankDetails.senderAccountName;
      data.senderTransactionRef = validatedData.bankDetails.senderTransactionRef;
      data.transferredAt = validatedData.bankDetails.transferredAt;
    }

    if (validatedData.providerRef) {
      data.providerRef = validatedData.providerRef;
    }

    if (validatedData.channel) {
      data.channel = validatedData.channel;
    }

    if (validatedData.authorization !== undefined) {
      data.authorization =
        validatedData.authorization as Prisma.InputJsonValue;
    }

    // Internal cash payments are immediately successful
    if (validatedData.provider === 'INTERNAL') {
      data.paidAt = new Date();
    }

    return db.payment.create({
      data,
    });
  }

  async updatePaymentManually(
    paymentId: string,
    payload: UpdatePaymentSchema
  ): Promise<Payment> {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
      });

      if (!payment) {
        throw new NotFoundError('Payment not found');
      }

      const data: PaymentUpdateInput = {
        ...(payload.status !== undefined && { status: payload.status }),
        ...(payload.providerRef !== undefined && {
          providerRef: payload.providerRef,
        }),
        ...buildRefundUpdate(payment, payload),
      };

      const updatedPayment = await this.applyPaymentUpdate(
        payment.id,
        data,
        tx
      );

      await this.transactionService.syncTransaction(updatedPayment, tx);

      return updatedPayment;
    });
  }

  // PRIVATE METHODS
  private async applyPaymentUpdate(
    paymentId: string,
    data: PaymentUpdateInput,
    db: Prisma.TransactionClient | PrismaClient = prisma
  ): Promise<Payment> {
    return db.payment.update({
      where: { id: paymentId },
      data,
    });
  }

  private async handleCashPayment(
    payload: Omit<InitiatePaymentSchema, 'bookingId' | 'userId'>,
    transaction: Transaction,
    tx: Prisma.TransactionClient
  ): Promise<Payment> {
    const generatedProvRef = PaymentUtils.generateInternalProviderRef(payload.channel);
    const payment = await this.createPayment(
      {
        ...payload,
        provider: 'INTERNAL',
        status: PaymentStatus.SUCCESS,
        providerRef: generatedProvRef,
        amount: transaction.paidAmount,
        transactionId: transaction.id,
      },
      { id: transaction.id },
      tx
    );

    // console.log('CREATED PAYMENT:', payment);

    await this.transactionService.syncTransaction(payment, tx);

    return payment;
  }

  private async handleOpayPayment(
    payload: Omit<InitiatePaymentSchema, 'bookingId' | 'userId'>,
    transaction: Transaction,
    profile: Awaited<ReturnType<typeof ProfileService.getActiveProfile>>,
    booking: Awaited<ReturnType<typeof BookingService.getBooking>>,
    customerName: string,
    tx: Prisma.TransactionClient
  ): Promise<Payment> {
    let providerRef: string | undefined;
    let paymentStatus = payload.status;

    try {
      const opayResponse = await opayService.initializePayment({
        amount: {
          currency: payload.currency,
          total: payload.amount,
        },
        callbackUrl: WEBHOOK_URL_FOR_OPAY,
        country: 'NG',
        product: {
          description: booking.service.description,
          name: booking.service.name,
        },
        reference: transaction.transactionRef,
        payMethod: payload.channel,
        bankcard: {
          enable3DS: true,
          ...payload.card,
        },
        returnUrl: PAYMENT_REDIRECT_URL,
        customerName:
          payload.userInfo?.customerName ?? customerName,
        userPhone:
          payload.userInfo?.userPhone ??
          profile?.phoneNumber,
        sn: payload.sn?.serialNumber,
        userInfo: {
          userEmail:
            payload.userInfo?.email ??
            profile?.user.email,
          userId: transaction.userId,
          userName:
            payload.userInfo?.customerName ??
            customerName,
          userMobile:
            payload.userInfo?.userMobile ??
            profile?.phoneNumber,
        },
      });

      if (
        opayResponse.data.message === 'SUCCESSFUL' &&
        opayResponse.data.data
      ) {
        providerRef = opayResponse.data.data.reference;
        paymentStatus = this.mapPaymentStatus(
          opayResponse.data.data.status
        );
      }
    } catch {
      throw new ServiceUnavailableError(
        'Unable to initialize payment.'
      );
    }

    if (!providerRef) {
      throw new ServiceUnavailableError(
        'Unable to initialize payment.'
      );
    }

    return this.createPayment(
      {
        ...payload,
        providerRef,
        status: paymentStatus,
        amount: transaction.paidAmount,
        transactionId: transaction.id,
      },
      { id: transaction.id },
      tx
    );
  }

  private async handleOtherBankTransfers(
    payload: Omit<InitiatePaymentSchema, 'bookingId' | 'userId'>,
    transaction: Transaction,
    tx: Prisma.TransactionClient
  ): Promise<Payment> {
    // user sends in bankinfo
    // keep payment as initiated
    const { bankDetails, ...otherPayload } = payload;

    const validatedData = PaymentValidation.otherBankTransferSchema.parse(bankDetails);

    const payment = await this.createPayment(
      {
        ...validatedData,
        ...otherPayload,
        provider: 'INTERNAL',
        status: PaymentStatus.PENDING_VERIFICATION,
        providerRef: undefined,
        amount: transaction.paidAmount,
        transactionId: transaction.id,
      },
      { id: transaction.id },
      tx
    );
    //sync for accuracy
    await this.transactionService.syncTransaction(payment, tx);
    return payment;
  }

  mapPaymentStatus(status: string): PaymentStatus {
    switch (status.toUpperCase()) {
      case 'INITIAL':
        return PaymentStatus.INITIATED;

      case 'PENDING':
        return PaymentStatus.PENDING;

      case 'SUCCESS':
        return PaymentStatus.SUCCESS;

      case 'FAIL':
        return PaymentStatus.FAILED;

      case 'CLOSE':
        return PaymentStatus.ABANDONED;

      case 'REFUNDED':
        return PaymentStatus.REFUNDED;

      case 'PARTIALLY_REFUNDED':
        return PaymentStatus.PARTIALLY_REFUNDED;

      case 'REVERSED':
        return PaymentStatus.REVERSED;

      default:
        return PaymentStatus.PENDING;
    }
  }
}

export const paymentService = new PaymentService();