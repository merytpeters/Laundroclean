CREATE TYPE "DeliveryTripType" AS ENUM ('SINGLE_TRIP', 'ROUND_TRIP');
ALTER TYPE "ExpenseCategory" ADD VALUE IF NOT EXISTS 'DELIVERY';

ALTER TABLE "service areas" ADD COLUMN "pickup_delivery_fee" DECIMAL(65,30) NOT NULL DEFAULT 0;
ALTER TABLE "service areas" ADD COLUMN "pickup_trip_type" "DeliveryTripType" NOT NULL DEFAULT 'SINGLE_TRIP';

ALTER TABLE "bookings" ADD COLUMN "service_area_id" TEXT;
ALTER TABLE "bookings" ADD COLUMN "delivery_fee" DECIMAL(65,30) NOT NULL DEFAULT 0;
ALTER TABLE "bookings" ADD COLUMN "pickup_trip_type" "DeliveryTripType";

ALTER TABLE "expenses" ADD COLUMN "booking_id" TEXT;

CREATE UNIQUE INDEX "expenses_booking_id_key" ON "expenses"("booking_id");

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_service_area_id_fkey" FOREIGN KEY ("service_area_id") REFERENCES "service areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
