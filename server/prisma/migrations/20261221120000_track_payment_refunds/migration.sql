ALTER TABLE "payments" ADD COLUMN "refundedAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payments" ADD COLUMN "refundedAt" TIMESTAMP(3);
ALTER TABLE "payments" ADD COLUMN "deliveryFeeReturned" BOOLEAN NOT NULL DEFAULT false;
