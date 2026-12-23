import { jest, describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../src/config/prisma';
import BookingService from '../../src/modules/booking/booking.service';
import BookingUtils from '../../src/modules/booking/booking.utils';
import ServiceareaService from '../../src/modules/locations/serviceArea/servicearea.service';
import DropOffPointUtils from '../../src/modules/locations/dropoffPoint/dropoffpoint.utils';
import { TransactionService } from '../../src/modules/financialtransactions/transaction/transaction.service';
import { PaymentUtils } from '../../src/modules/financialtransactions/index.js';
import type { ServiceArea } from '@prisma/client';

describe('Pickup delivery fee', () => {
  let service: { id: string };
  let serviceArea: ServiceArea;
  let inactiveServiceArea: ServiceArea;
  let dropOffPoint: { id: string };
  let pickupBookingId: string;
  let pickupPaymentId: string;
  let dropOffBookingId: string;

  beforeAll(async () => {
    await prisma.expense.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.transaction.deleteMany();
    await prisma.bookingNotifications.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.servicePrice.deleteMany();
    await prisma.service.deleteMany();
    await prisma.dropOffPoint.deleteMany();
    await prisma.serviceArea.deleteMany();
    await prisma.profile.deleteMany();
    await prisma.user.deleteMany();

    service = await prisma.service.create({
      data: { name: 'DeliveryFeeService', description: 'Delivery fee tests' },
    });
    await prisma.servicePrice.create({
      data: {
        serviceId: service.id,
        amount: '100',
        currency: 'NAIRA',
        pricingType: 'FLAT_RATE',
        isActive: true,
      },
    });

    serviceArea = await prisma.serviceArea.create({
      data: {
        name: 'Fee Area',
        latMin: 6,
        latMax: 7,
        lngMin: 3,
        lngMax: 4,
        isActive: true,
        pickupDeliveryFee: '500',
        pickupTripType: 'ROUND_TRIP',
      },
    });

    // Overlaps the active area with a different fee; it must never be selected.
    inactiveServiceArea = await prisma.serviceArea.create({
      data: {
        name: 'Inactive Fee Area',
        latMin: 6,
        latMax: 7,
        lngMin: 3,
        lngMax: 4,
        isActive: false,
        pickupDeliveryFee: '777',
        pickupTripType: 'SINGLE_TRIP',
      },
    });

    dropOffPoint = await prisma.dropOffPoint.create({
      data: {
        name: 'Fee Drop-off Point',
        address: '12 Broad Street, Lagos',
        lat: 6.4,
        lng: 3.4,
        isActive: true,
      },
    });

    jest.spyOn(DropOffPointUtils, 'getLatLonFromAddress').mockResolvedValue({ lat: 6.5, lon: 3.5 } as any);
    jest.spyOn(BookingUtils, 'geocodeAddress').mockImplementation(async (address: string) => (
      address.includes('Outside')
        ? { lat: 10, lng: 10 }
        : { lat: 6.5, lng: 3.5 }
    ) as any);
    jest.spyOn(BookingUtils, 'nearestDropOffPoint').mockResolvedValue(null as any);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await prisma.expense.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.transaction.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.$disconnect();
  });

  it('snapshots the configured pickup fee and trip type into the booking total', async () => {
    const { booking } = await BookingService.createBooking(
      {
        serviceId: service.id,
        deliveryType: 'PICK_UP',
        address: {
          addressLine1: '1 Test Street, Lagos',
          phoneNumber: '08000000001',
        },
      } as any,
      'pickup-fee@test.com'
    );

    pickupBookingId = booking.id;

    expect(Number(booking.totalAmount)).toBe(100);
    expect(Number(booking.deliveryFee)).toBe(500);
    expect(booking.pickupTripType).toBe('ROUND_TRIP');
    expect(booking.serviceAreaId).toBe(serviceArea.id);
    expect(Number(booking.finalAmount)).toBe(600);
  });

  it('does not charge a delivery fee for drop-off bookings', async () => {
    const { booking } = await BookingService.createBooking(
      {
        serviceId: service.id,
        deliveryType: 'DROP_OFF',
        dropOffPointId: dropOffPoint.id,
        address: {
          addressLine1: '1 Test Street, Lagos',
          phoneNumber: '08000000002',
        },
      } as any,
      'dropoff-fee@test.com'
    );

    dropOffBookingId = booking.id;

    expect(Number(booking.deliveryFee)).toBe(0);
    expect(booking.pickupTripType).toBeNull();
    expect(Number(booking.finalAmount)).toBe(100);
  });

  it('keeps the historical fee after the service area fee is changed', async () => {
    await ServiceareaService.updateServiceArea(
      { pickupDeliveryFee: 900, pickupTripType: 'SINGLE_TRIP' },
      { id: serviceArea.id }
    );

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: pickupBookingId } });
    expect(Number(booking.deliveryFee)).toBe(500);
    expect(booking.pickupTripType).toBe('ROUND_TRIP');
    expect(Number(booking.finalAmount)).toBe(600);
  });

  it('resolves an active service area and its pickup fee from an address', async () => {
    const result = await ServiceareaService.resolveServiceAreaForAddress('1 Test Street, Lagos', 'PICK_UP');
    expect(result.isCovered).toBe(true);
    expect(result.serviceArea?.id).toBe(serviceArea.id);
    expect(result.deliveryFee).toBe(900);
    expect(result.pickupTripType).toBe('SINGLE_TRIP');

    const dropOffResult = await ServiceareaService.resolveServiceAreaForAddress('1 Test Street, Lagos', 'DROP_OFF');
    expect(dropOffResult.deliveryFee).toBe(0);
  });

  it('re-resolves the active area when a pickup booking address is updated', async () => {
    const { booking } = await BookingService.createBooking(
      {
        serviceId: service.id,
        deliveryType: 'PICK_UP',
        address: {
          addressLine1: '2 Test Street, Lagos',
          phoneNumber: '08000000003',
        },
      } as any,
      'update-fee@test.com'
    );
    expect(booking.serviceAreaId).toBe(serviceArea.id);
    expect(booking.pickupTripType).toBe('SINGLE_TRIP');

    await ServiceareaService.updateServiceArea({ pickupDeliveryFee: 1200 }, { id: serviceArea.id });

    const { booking: updated } = await BookingService.updateBooking(
      {
        address: {
          addressLine1: '3 Test Street, Lagos',
          phoneNumber: '08000000003',
        },
      } as any,
      booking.id
    );

    expect(updated.serviceAreaId).toBe(serviceArea.id);
    expect(Number(updated.deliveryFee)).toBe(1200);
    expect(updated.pickupTripType).toBe('SINGLE_TRIP');
    expect(Number(updated.totalAmount)).toBe(100);
    expect(Number(updated.finalAmount)).toBe(1300);
  });

  it('rejects a pickup address update outside every active service area', async () => {
    const { booking } = await BookingService.createBooking(
      {
        serviceId: service.id,
        deliveryType: 'PICK_UP',
        address: {
          addressLine1: '4 Test Street, Lagos',
          phoneNumber: '08000000004',
        },
      } as any,
      'outside-fee@test.com'
    );

    await expect(BookingService.updateBooking(
      {
        address: {
          addressLine1: '99 Outside Street, Lagos',
          phoneNumber: '08000000004',
        },
      } as any,
      booking.id
    )).rejects.toThrow(/Pickup not available in your area/);

    const unchanged = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(Number(unchanged.deliveryFee)).toBe(1200);
  });

  it('allows a drop-off address update outside service areas without a delivery fee', async () => {
    const { booking } = await BookingService.updateBooking(
      {
        address: {
          addressLine1: '99 Outside Street, Lagos',
          phoneNumber: '08000000002',
        },
      } as any,
      dropOffBookingId
    );

    expect(booking.serviceAreaId).toBeNull();
    expect(Number(booking.deliveryFee)).toBe(0);
    expect(booking.pickupTripType).toBeNull();
    expect(Number(booking.finalAmount)).toBe(100);
  });

  it('records a single DELIVERY expense when payment succeeds', async () => {
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: pickupBookingId },
      include: { profile: true },
    });
    const paidAmount = PaymentUtils.toMinorUnit(Number(booking.finalAmount));

    const transaction = await prisma.transaction.create({
      data: {
        bookingId: booking.id,
        userId: booking.profile.userId,
        paidAmount,
        transactionRef: `TXN_FEE_TEST_${Date.now()}`,
      },
    });

    const payment = await prisma.payment.create({
      data: {
        transactionId: transaction.id,
        provider: 'INTERNAL',
        status: 'SUCCESS',
        amount: paidAmount,
        currency: booking.currency,
        paidAt: new Date(),
      },
    });
    pickupPaymentId = payment.id;

    const transactionService = new TransactionService();
    await transactionService.syncTransaction(payment);
    await transactionService.syncTransaction(payment);

    const expenses = await prisma.expense.findMany({ where: { bookingId: booking.id } });
    expect(expenses).toHaveLength(1);
    expect(expenses[0].category).toBe('DELIVERY');
    expect(expenses[0].amount).toBe(PaymentUtils.toMinorUnit(500));
    expect(expenses[0].description).toContain('ROUND_TRIP');
    expect(expenses[0].createdById).toBe(booking.profile.userId);
  });

  it('does not create an expense for a zero-fee drop-off booking', async () => {
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: dropOffBookingId },
      include: { profile: true },
    });
    const transaction = await prisma.transaction.create({
      data: {
        bookingId: booking.id,
        userId: booking.profile.userId,
        paidAmount: PaymentUtils.toMinorUnit(Number(booking.finalAmount)),
        transactionRef: `TXN_DROPOFF_TEST_${Date.now()}`,
      },
    });
    const payment = await prisma.payment.create({
      data: {
        transactionId: transaction.id,
        provider: 'INTERNAL',
        status: 'SUCCESS',
        amount: transaction.paidAmount,
        currency: booking.currency,
        paidAt: new Date(),
      },
    });

    await new TransactionService().syncTransaction(payment);

    const expenses = await prisma.expense.findMany({ where: { bookingId: booking.id } });
    expect(expenses).toHaveLength(0);
  });

  it('refreshes an unpaid pending transaction when the booked fee changes', async () => {
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: pickupBookingId },
      include: { profile: true },
    });
    const stale = await prisma.transaction.create({
      data: {
        bookingId: booking.id,
        userId: booking.profile.userId,
        paidAmount: 1,
        transactionRef: `TXN_STALE_FEE_${Date.now()}`,
      },
    });

    const refreshed = await new TransactionService().createTransaction({
      bookingId: booking.id,
      userId: booking.profile.userId,
    });

    expect(refreshed.id).toBe(stale.id);
    expect(refreshed.paidAmount).toBe(PaymentUtils.toMinorUnit(Number(booking.finalAmount)));
  });

  it('keeps the delivery expense on refund unless the fee was explicitly returned', async () => {
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: pickupPaymentId },
    });
    const transactionService = new TransactionService();

    const refunded = await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'REFUNDED',
        refundedAmount: payment.amount,
        refundedAt: new Date(),
        deliveryFeeReturned: false,
      },
    });
    await transactionService.syncTransaction(refunded);

    expect(
      await prisma.expense.count({ where: { bookingId: pickupBookingId, category: 'DELIVERY' } })
    ).toBe(1);

    const feeReturned = await prisma.payment.update({
      where: { id: payment.id },
      data: { deliveryFeeReturned: true },
    });
    await transactionService.syncTransaction(feeReturned);

    expect(
      await prisma.expense.count({ where: { bookingId: pickupBookingId, category: 'DELIVERY' } })
    ).toBe(0);
  });
});

export {};
