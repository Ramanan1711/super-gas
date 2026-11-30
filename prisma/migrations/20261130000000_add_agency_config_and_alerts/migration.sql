-- CreateTable
CREATE TABLE "AgencyConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "agency" JSONB NOT NULL,
    "commercialPricing" JSONB NOT NULL,
    "fleetControls" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgencyConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_dispatch_alerts" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_dispatch_alerts_pkey" PRIMARY KEY ("id")
);
