CREATE TABLE "PropertyManagerProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyName" TEXT,
    "phone" TEXT,
    "role" TEXT,
    "slug" TEXT,
    "brandColor" TEXT,
    "tagline" TEXT,
    "businessType" TEXT,
    "screeningEnabled" BOOLEAN NOT NULL DEFAULT false,
    "backgroundCheckRequired" BOOLEAN NOT NULL DEFAULT false,
    "paymentRemindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyManagerProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Property" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "type" TEXT NOT NULL DEFAULT 'RESIDENTIAL',
    "unitCount" INTEGER NOT NULL DEFAULT 1,
    "occupiedUnits" INTEGER NOT NULL DEFAULT 0,
    "rentAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "petFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lateFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lateGraceDays" INTEGER NOT NULL DEFAULT 5,
    "utilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Property_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyUnit" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "unitNumber" TEXT NOT NULL,
    "beds" INTEGER NOT NULL DEFAULT 1,
    "baths" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "sqft" INTEGER NOT NULL DEFAULT 0,
    "rentAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'VACANT',

    CONSTRAINT "PropertyUnit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyTenant" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "propertyId" TEXT,
    "unitId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "riskBand" TEXT,
    "riskScore" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyTenant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyLease" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "unitId" TEXT,
    "tenantId" TEXT,
    "tenantName" TEXT,
    "tenantEmail" TEXT,
    "leaseType" TEXT NOT NULL DEFAULT 'STANDARD',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "rentAmount" DOUBLE PRECISION NOT NULL,
    "depositAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "documentUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyLease_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyMaintenanceTicket" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "propertyId" TEXT,
    "tenantId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "cost" DOUBLE PRECISION,
    "contractor" TEXT,
    "contractorEmail" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyMaintenanceTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyRentPayment" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "propertyId" TEXT,
    "tenantId" TEXT,
    "leaseId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "period" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "method" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueDate" TIMESTAMP(3),

    CONSTRAINT "PropertyRentPayment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyActivity" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropertyActivity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyWebhook" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropertyWebhook_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyAppointment" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "propertyId" TEXT,
    "tenantEmail" TEXT NOT NULL,
    "tenantName" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropertyAppointment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PropertyApplication" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "propertyId" TEXT,
    "tenantEmail" TEXT NOT NULL,
    "tenantName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decisionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyApplication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PropertyManagerProfile_userId_key" ON "PropertyManagerProfile"("userId");

CREATE UNIQUE INDEX "PropertyManagerProfile_slug_key" ON "PropertyManagerProfile"("slug");

CREATE INDEX "Property_managerId_idx" ON "Property"("managerId");

CREATE INDEX "PropertyUnit_propertyId_idx" ON "PropertyUnit"("propertyId");

CREATE INDEX "PropertyTenant_managerId_idx" ON "PropertyTenant"("managerId");

CREATE INDEX "PropertyTenant_email_idx" ON "PropertyTenant"("email");

CREATE INDEX "PropertyLease_managerId_idx" ON "PropertyLease"("managerId");

CREATE INDEX "PropertyLease_status_idx" ON "PropertyLease"("status");

CREATE INDEX "PropertyMaintenanceTicket_managerId_idx" ON "PropertyMaintenanceTicket"("managerId");

CREATE INDEX "PropertyMaintenanceTicket_status_idx" ON "PropertyMaintenanceTicket"("status");

CREATE INDEX "PropertyRentPayment_managerId_idx" ON "PropertyRentPayment"("managerId");

CREATE INDEX "PropertyRentPayment_paidAt_idx" ON "PropertyRentPayment"("paidAt");

CREATE INDEX "PropertyActivity_managerId_createdAt_idx" ON "PropertyActivity"("managerId", "createdAt");

CREATE INDEX "PropertyWebhook_managerId_idx" ON "PropertyWebhook"("managerId");

CREATE INDEX "PropertyAppointment_managerId_idx" ON "PropertyAppointment"("managerId");

CREATE INDEX "PropertyApplication_managerId_idx" ON "PropertyApplication"("managerId");

ALTER TABLE "Property" ADD CONSTRAINT "Property_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyUnit" ADD CONSTRAINT "PropertyUnit_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyTenant" ADD CONSTRAINT "PropertyTenant_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyTenant" ADD CONSTRAINT "PropertyTenant_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyTenant" ADD CONSTRAINT "PropertyTenant_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "PropertyUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyLease" ADD CONSTRAINT "PropertyLease_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyLease" ADD CONSTRAINT "PropertyLease_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyLease" ADD CONSTRAINT "PropertyLease_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "PropertyUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyLease" ADD CONSTRAINT "PropertyLease_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "PropertyTenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyMaintenanceTicket" ADD CONSTRAINT "PropertyMaintenanceTicket_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyMaintenanceTicket" ADD CONSTRAINT "PropertyMaintenanceTicket_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyMaintenanceTicket" ADD CONSTRAINT "PropertyMaintenanceTicket_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "PropertyTenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyRentPayment" ADD CONSTRAINT "PropertyRentPayment_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyRentPayment" ADD CONSTRAINT "PropertyRentPayment_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyRentPayment" ADD CONSTRAINT "PropertyRentPayment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "PropertyTenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyRentPayment" ADD CONSTRAINT "PropertyRentPayment_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "PropertyLease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyActivity" ADD CONSTRAINT "PropertyActivity_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyWebhook" ADD CONSTRAINT "PropertyWebhook_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyAppointment" ADD CONSTRAINT "PropertyAppointment_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyAppointment" ADD CONSTRAINT "PropertyAppointment_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PropertyApplication" ADD CONSTRAINT "PropertyApplication_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "PropertyManagerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PropertyApplication" ADD CONSTRAINT "PropertyApplication_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;
