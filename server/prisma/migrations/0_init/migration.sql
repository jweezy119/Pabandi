-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'BUSINESS_OWNER', 'FREELANCER', 'OPERATOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "PayoutMethod" AS ENUM ('WALLET', 'BANK_ESFCA', 'RAAST', 'IBAN', 'JAZZCASH', 'EASYPAISA');

-- CreateEnum
CREATE TYPE "ProfileType" AS ENUM ('CLIENT', 'FREELANCER', 'BUSINESS', 'CONTRACTOR', 'SERVICE_BUSINESS', 'SOLO_BUILDER');

-- CreateEnum
CREATE TYPE "UserMode" AS ENUM ('CUSTOMER', 'BUSINESS', 'FREELANCER');

-- CreateEnum
CREATE TYPE "BusinessCategory" AS ENUM ('SALON', 'BARBERSHOP', 'SPA', 'RESTAURANT', 'CAFE', 'FITNESS', 'FITNESS_CENTER', 'HEALTHCARE', 'PROFESSIONAL', 'RETAIL', 'FREELANCE', 'CLEANING', 'CLINIC', 'ROOFING', 'HVAC', 'SECURITY', 'CONTRACTOR', 'HOTEL', 'PROPERTY_RENTAL', 'OTHER');

-- CreateEnum
CREATE TYPE "CheckoutStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'EXPIRED', 'PAID', 'FUNDED', 'RELEASED', 'CANCELLED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "WorkOrderStatus" AS ENUM ('DRAFT', 'PENDING_ASSIGNMENT', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('EMERGENCY', 'URGENT', 'ROUTINE');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('NOT_READY', 'READY', 'INVOICED', 'PAID', 'draft', 'sent', 'paid', 'overdue');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "DisputeType" AS ENUM ('NO_SHOW', 'POOR_SERVICE', 'UNAUTHORIZED_CHARGE', 'CANCELLATION_POLICY', 'LATE_ARRIVAL', 'DAMAGED_PROPERTY', 'OTHER');

-- CreateEnum
CREATE TYPE "DisputeOutcome" AS ENUM ('PENDING', 'REFUNDED', 'MERCHANT_FAVORED', 'SPLIT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RepairOrderStatus" AS ENUM ('CHECKED_IN', 'INSPECTING', 'NEEDS_APPROVAL', 'PENDING_MANUAL_REVIEW', 'IN_PROGRESS', 'READY');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "companyName" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "profileType" "ProfileType",
    "payoutMethod" "PayoutMethod",
    "payoutAccountRef" TEXT,
    "isPayoutVerified" BOOLEAN NOT NULL DEFAULT false,
    "payoutVerifiedAt" TIMESTAMP(3),
    "isEmailVerified" BOOLEAN NOT NULL DEFAULT false,
    "isPhoneVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationCode" TEXT,
    "verificationCodeExpires" TIMESTAMP(3),
    "reliabilityScore" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "trustScore" DOUBLE PRECISION NOT NULL DEFAULT 70.0,
    "disputeRate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "minimumSellerTrustScore" INTEGER NOT NULL DEFAULT 0,
    "verificationTier" TEXT NOT NULL DEFAULT 'BASIC',
    "fcmToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "googleId" TEXT,
    "facebookId" TEXT,
    "githubId" TEXT,
    "telegramId" TEXT,
    "microsoftId" TEXT,
    "resetToken" TEXT,
    "resetTokenExpires" TIMESTAMP(3),
    "linkedinId" TEXT,
    "profilePictureUrl" TEXT,
    "tiktokId" TEXT,
    "twitterId" TEXT,
    "walletAddress" TEXT,
    "stripeCustomerId" TEXT,
    "pabBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "usdcBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "activeMode" "UserMode" NOT NULL DEFAULT 'CUSTOMER',
    "preferredMode" TEXT NOT NULL DEFAULT 'business',
    "username" TEXT,
    "bio" TEXT,
    "tagline" TEXT,
    "location" TEXT,
    "websiteUrl" TEXT,
    "avatarUrl" TEXT,
    "bannerUrl" TEXT,
    "bannerColor" TEXT DEFAULT '#C97B5A',
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "accountLockedUntil" TIMESTAMP(3),
    "gracePeriodUntil" TIMESTAMP(3),
    "nonce" TEXT,
    "commerceScore" DOUBLE PRECISION DEFAULT 70.0,
    "hospitalityScore" DOUBLE PRECISION DEFAULT 70.0,
    "freelanceScore" DOUBLE PRECISION DEFAULT 70.0,
    "appointmentScore" DOUBLE PRECISION DEFAULT 70.0,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "menuJson" JSONB,
    "menuSyncedAt" TIMESTAMP(3),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "profileType" "ProfileType",
    "category" "BusinessCategory" NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'Pakistan',
    "postalCode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "googlePlaceId" TEXT,
    "externalId" TEXT,
    "stripeAccountId" TEXT,
    "businessTier" TEXT NOT NULL DEFAULT 'STANDARD',
    "logoUrl" TEXT,
    "coverImageUrl" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "bookingAdvanceDays" INTEGER NOT NULL DEFAULT 30,
    "cancellationHours" INTEGER NOT NULL DEFAULT 24,
    "requireDeposit" BOOLEAN NOT NULL DEFAULT false,
    "depositAmount" DOUBLE PRECISION,
    "depositPercentage" DOUBLE PRECISION,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "acceptsAgentBookings" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "rating" DOUBLE PRECISION,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "reliabilityScore" DOUBLE PRECISION DEFAULT 50.0,
    "trustScore" DOUBLE PRECISION NOT NULL DEFAULT 70.0,
    "fairPriceScore" DOUBLE PRECISION NOT NULL DEFAULT 85.0,
    "communicationScore" DOUBLE PRECISION NOT NULL DEFAULT 85.0,
    "state" TEXT NOT NULL DEFAULT '',
    "isClaimed" BOOLEAN NOT NULL DEFAULT true,
    "raastId" TEXT,
    "iban" TEXT,
    "slug" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "serviceAddress" TEXT,
    "serviceRadiusMiles" DOUBLE PRECISION DEFAULT 25,
    "maxConcurrentBookings" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrustPassport" (
    "id" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "agentId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'FREELANCER',
    "displayName" TEXT NOT NULL,
    "bio" TEXT,
    "walletAddress" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "privacySettings" JSONB,
    "socialLinks" JSONB,
    "portfolioItems" JSONB,
    "skills" JSONB,
    "headline" TEXT,
    "location" TEXT,
    "websiteUrl" TEXT,
    "avatarUrl" TEXT,
    "coverImageUrl" TEXT,
    "displayTheme" TEXT DEFAULT 'clay',
    "showOnPublicProfile" BOOLEAN NOT NULL DEFAULT true,
    "claimsCount" INTEGER NOT NULL DEFAULT 0,
    "riskScore" INTEGER,
    "riskBand" TEXT,
    "userId" TEXT,
    "score" DOUBLE PRECISION DEFAULT 70.0,
    "level" TEXT DEFAULT 'STANDARD',
    "verified" BOOLEAN DEFAULT false,
    "showUpScore" INTEGER DEFAULT 500,
    "paymentScore" INTEGER DEFAULT 500,
    "deliveryScore" INTEGER DEFAULT 500,
    "verifiedIdentity" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "fraudFlag" BOOLEAN NOT NULL DEFAULT false,
    "providerRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrustPassport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Technician" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phoneEncrypted" TEXT NOT NULL,
    "skills" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "experienceYears" INTEGER NOT NULL DEFAULT 0,
    "reliabilityScore" DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    "passportId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Technician_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phoneEncrypted" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrder" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "status" "WorkOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "priority" "Priority" NOT NULL DEFAULT 'ROUTINE',
    "issueType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "accessNotes" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "invoiceStatus" "InvoiceStatus" NOT NULL DEFAULT 'NOT_READY',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderAssignment" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),

    CONSTRAINT "WorkOrderAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderAttachment" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisputeEvidence" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "vcapHash" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisputeEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderAudit" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "requestId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Gig" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "requiredSkills" TEXT[],
    "budgetUsd" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "clientId" TEXT,
    "freelancerId" TEXT,
    "businessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Gig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "requiredSkills" TEXT[],
    "budgetUsd" DOUBLE PRECISION NOT NULL,
    "estimatedHours" INTEGER NOT NULL DEFAULT 0,
    "demandGrowthPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "vaultUsdc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "yieldEarnedUsdc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bestAgentId" TEXT,
    "bestConfidence" DOUBLE PRECISION,
    "createdBy" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "locationLabel" TEXT,
    "source" TEXT,
    "sourceRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectBid" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "confidencePct" DOUBLE PRECISION NOT NULL,
    "quoteUsd" DOUBLE PRECISION NOT NULL,
    "stakePab" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "breakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectBid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Escrow" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "payerId" TEXT NOT NULL,
    "payeeId" TEXT NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "releasedBy" TEXT,
    "refundReason" TEXT,
    "businessId" TEXT,
    "userId" TEXT,
    "platformFeeAmount" DOUBLE PRECISION,
    "platformFeeStatus" TEXT DEFAULT 'NONE',
    "description" TEXT,
    "deliverableHash" TEXT,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Escrow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UniversalEscrow" (
    "id" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "template" TEXT NOT NULL DEFAULT 'custom',
    "parties" JSONB NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USDC',
    "conditions" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "deadline" TIMESTAMP(3),
    "metadata" JSONB,
    "rail" TEXT,
    "txHash" TEXT,
    "receiptRef" TEXT,
    "settledAt" TIMESTAMP(3),
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UniversalEscrow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "reportedById" TEXT,
    "type" "DisputeType" NOT NULL,
    "description" TEXT,
    "outcome" "DisputeOutcome" NOT NULL DEFAULT 'PENDING',
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "stakedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "contextType" TEXT,
    "contextId" TEXT,
    "evidenceUrls" TEXT[],
    "aiReview" JSONB,
    "aiConfidence" DOUBLE PRECISION,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clientId" TEXT,
    "slotStart" TIMESTAMP(3) NOT NULL,
    "slotEnd" TIMESTAMP(3) NOT NULL,
    "serviceType" TEXT NOT NULL,
    "depositAmount" DOUBLE PRECISION,
    "depositStatus" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "paymentRef" TEXT,
    "paidVia" TEXT,
    "metadata" JSONB,
    "clientAddress" TEXT,
    "clientLat" DOUBLE PRECISION,
    "clientLng" DOUBLE PRECISION,
    "distanceMiles" DOUBLE PRECISION,
    "driveMinutes" INTEGER,
    "travelFee" DOUBLE PRECISION DEFAULT 0,
    "depositReason" TEXT,
    "depositPaid" BOOLEAN NOT NULL DEFAULT false,
    "escrowStatus" TEXT,
    "completedAt" TIMESTAMP(3),
    "passportId" TEXT,
    "employeeId" TEXT,
    "checkedInAt" TIMESTAMP(3),
    "checkedOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "workOrderId" TEXT,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingRisk" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "riskScore" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "band" TEXT NOT NULL,
    "policy" TEXT NOT NULL,
    "factors" JSONB NOT NULL,
    "features" JSONB NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "calibrated" BOOLEAN NOT NULL DEFAULT false,
    "outcome" TEXT,
    "outcomeAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingRisk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentApiKey" (
    "id" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "hmacSecret" TEXT,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "agentId" TEXT,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spendLimitUsd" DOUBLE PRECISION,
    "spendUsedUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentActionAudit" (
    "id" TEXT NOT NULL,
    "agentKeyId" TEXT NOT NULL,
    "agentId" TEXT,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "amountUsd" DOUBLE PRECISION,
    "currency" TEXT DEFAULT 'USD',
    "status" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentActionAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaidProof" (
    "id" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "rail" TEXT,
    "txHash" TEXT,
    "receiptRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaidProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "dateIssued" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dateDue" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "lineItems" JSONB NOT NULL,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "sentAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "paymentLink" TEXT,
    "transactionHash" TEXT,
    "clientPassportId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "businessId" TEXT,
    "bookingId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "paymentMethod" TEXT NOT NULL,
    "transactionId" TEXT,
    "gatewayResponse" JSONB,
    "refunded" BOOLEAN NOT NULL DEFAULT false,
    "refundedAt" TIMESTAMP(3),
    "refundAmount" DOUBLE PRECISION,
    "platformFeeAmount" DOUBLE PRECISION,
    "platformFeeStatus" TEXT DEFAULT 'NONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReceipt" (
    "id" TEXT NOT NULL,
    "transactionRef" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "receiverId" TEXT NOT NULL,
    "senderId" TEXT,
    "bank" TEXT,
    "timestamp" TIMESTAMP(3),
    "screenshotUrl" TEXT,
    "imageHash" TEXT,
    "imageStorageKey" TEXT,
    "imageUrl" TEXT,
    "rawJson" JSONB,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "intentId" TEXT,
    "paymentId" TEXT,
    "verifiedBy" TEXT,
    "reviewNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountUsdc" DOUBLE PRECISION NOT NULL,
    "feeUsdc" DOUBLE PRECISION NOT NULL,
    "netUsdc" DOUBLE PRECISION NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'BANK',
    "destinationRef" TEXT,
    "offrampIntentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SETTLED',
    "txHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "payoutMethod" TEXT NOT NULL,
    "destinationRef" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiquidityProvider" (
    "id" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "displayName" TEXT,
    "raastId" TEXT,
    "jazzCashAccount" TEXT,
    "bankIban" TEXT,
    "pkrReserveUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "collateralUsdc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lockedCollateralUsdc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "trustScore" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "tier" TEXT NOT NULL DEFAULT 'BRONZE',
    "maxSingleUsdc" DOUBLE PRECISION NOT NULL DEFAULT 500,
    "dailyLimitUsdc" DOUBLE PRECISION NOT NULL DEFAULT 2000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiquidityProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfframpIntent" (
    "id" TEXT NOT NULL,
    "customerWallet" TEXT NOT NULL,
    "businessId" TEXT,
    "amountUsdc" DOUBLE PRECISION NOT NULL,
    "minRatePkr" DOUBLE PRECISION NOT NULL,
    "destinationType" TEXT NOT NULL,
    "destinationRef" TEXT NOT NULL,
    "lockedTxHash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING_LP',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "matchedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "lpWallet" TEXT,
    "feePct" DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    "quotePkr" DOUBLE PRECISION,
    "metadata" JSONB,
    "idempotencyKey" TEXT,

    CONSTRAINT "OfframpIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfframpProof" (
    "id" TEXT NOT NULL,
    "intentId" TEXT NOT NULL,
    "lpWallet" TEXT NOT NULL,
    "imageHash" TEXT,
    "imageStorageKey" TEXT,
    "imageUrl" TEXT,
    "plainTextExtract" JSONB,
    "verifyResult" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),

    CONSTRAINT "OfframpProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ledger" (
    "id" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "referenceId" TEXT,
    "description" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelegramBot" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "botToken" TEXT NOT NULL,
    "botUsername" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramBot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_clients" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "company" TEXT,
    "companyId" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "stage" TEXT DEFAULT 'LEAD',
    "totalJobs" INTEGER NOT NULL DEFAULT 0,
    "totalSpent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastJobAt" TIMESTAMP(3),
    "reliabilityScore" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "passportId" TEXT,
    "marketingOptIn" BOOLEAN NOT NULL DEFAULT true,
    "marketingOptInAt" TIMESTAMP(3),
    "customData" JSONB,

    CONSTRAINT "crm_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessSettings" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "enabledModules" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabledFeatures" JSONB,
    "customFields" JSONB,
    "dashboardLayout" JSONB,
    "dashboardTheme" JSONB,
    "vertical" TEXT,
    "allowDisputes" BOOLEAN NOT NULL DEFAULT true,
    "maxAdvanceBookingDays" INTEGER NOT NULL DEFAULT 30,
    "depositPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "autoConfirmBookings" BOOLEAN NOT NULL DEFAULT false,
    "smsReminders" BOOLEAN NOT NULL DEFAULT false,
    "emailReminders" BOOLEAN NOT NULL DEFAULT true,
    "cancellationNoticeHours" INTEGER NOT NULL DEFAULT 24,

    CONSTRAINT "BusinessSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessHours" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "openTime" TEXT NOT NULL,
    "closeTime" TEXT NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessService" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" DOUBLE PRECISION NOT NULL,
    "duration" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "category" TEXT,
    "imageUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SquareConnection" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "squareLocationId" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SquareConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "actionUrl" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "sessionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "properties" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataRetentionPolicy" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "retentionDays" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "applyToDeletedUsers" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataRetentionPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataRetentionLog" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "recordsDeleted" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "DataRetentionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckoutSession" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "source" TEXT DEFAULT 'UNIVERSAL',
    "escrowTerms" JSONB,
    "metadata" JSONB,
    "successUrl" TEXT NOT NULL,
    "cancelUrl" TEXT NOT NULL,
    "status" "CheckoutStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FiatPayment" (
    "id" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reference" TEXT NOT NULL,
    "payerId" TEXT,
    "payeeId" TEXT NOT NULL,
    "businessId" TEXT,
    "paymentUrl" TEXT,
    "instructions" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedBy" TEXT,
    "rejectionReason" TEXT,
    "escrowId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FiatPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CryptoPayment" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'usdc',
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USDC',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reference" TEXT NOT NULL,
    "payerId" TEXT,
    "payeeId" TEXT,
    "txSignature" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CryptoPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessPaymentMethod" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "railId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessPaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LpChannel" (
    "id" TEXT NOT NULL,
    "lpId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "quietHours" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LpChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEndpoint" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "subscribedEvents" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "signingSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrustAuditTrail" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "previousScore" DOUBLE PRECISION NOT NULL,
    "newScore" DOUBLE PRECISION NOT NULL,
    "changeReason" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "weightUsed" DOUBLE PRECISION,
    "metadata" JSONB,
    "previousHash" TEXT,
    "currentHash" TEXT,
    "methodology" TEXT NOT NULL DEFAULT '1.0.0',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustAuditTrail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectSimulation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectType" TEXT NOT NULL,
    "initialFactors" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "finalEstimate" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectSimulation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationAgentRun" (
    "id" TEXT NOT NULL,
    "simulationId" TEXT NOT NULL,
    "agentRole" TEXT NOT NULL,
    "inputPayload" JSONB NOT NULL,
    "outputPayload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "executionTimeMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulationAgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_campaigns" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'EMAIL',
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "segment" TEXT,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_recipients" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "clientId" TEXT,
    "to" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "outreach_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_expenses" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "category" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "description" TEXT,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vendor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeAssessment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chargeCents" INTEGER NOT NULL,
    "feeCents" INTEGER NOT NULL,
    "processingCents" INTEGER NOT NULL,
    "marginCents" INTEGER NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "tier" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'accrued',
    "breakdown" JSONB,
    "idempotencyKey" TEXT NOT NULL,
    "billedAt" TIMESTAMP(3),
    "statementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationMatch" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT,
    "paymentRef" TEXT NOT NULL,
    "rail" TEXT NOT NULL,
    "amount" DECIMAL(18,6) NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "candidates" JSONB,
    "note" TEXT,
    "matchedAt" TIMESTAMP(3),
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "originalRail" TEXT,
    "lastRetryRail" TEXT,
    "lastFailureReason" TEXT,
    "failureKind" TEXT,
    "settlementStatus" TEXT NOT NULL DEFAULT 'pending',
    "settlesAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReconciliationMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmDeal" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "stage" TEXT NOT NULL DEFAULT 'LEAD',
    "probability" INTEGER NOT NULL DEFAULT 10,
    "expectedCloseDate" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "lostReason" TEXT,
    "notes" TEXT,
    "customData" JSONB,
    "clientId" TEXT,
    "ownerName" TEXT,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmDeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmTask" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "customData" JSONB,
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "dueDate" TIMESTAMP(3),
    "clientId" TEXT,
    "dealId" TEXT,
    "assignedTo" TEXT,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmActivity" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'NOTE',
    "description" TEXT,
    "clientId" TEXT,
    "dealId" TEXT,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmFile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "mimeType" TEXT,
    "size" INTEGER,
    "uploadedById" TEXT,
    "clientId" TEXT,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_employees" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "role" TEXT NOT NULL,
    "payRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "payType" TEXT NOT NULL DEFAULT 'HOURLY',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "jobsCompleted" INTEGER NOT NULL DEFAULT 0,
    "lastBookingAt" TIMESTAMP(3),
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_payrolls" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "hoursWorked" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "jobsCompleted" INTEGER NOT NULL DEFAULT 0,
    "grossPay" DOUBLE PRECISION NOT NULL,
    "deductions" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netPay" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_payrolls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_alerts" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "dismissed" BOOLEAN NOT NULL DEFAULT false,
    "dismissedAt" TIMESTAMP(3),
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmObjectDefinition" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "name" TEXT NOT NULL,
    "pluralName" TEXT,
    "icon" TEXT NOT NULL DEFAULT 'pentagon',
    "color" TEXT NOT NULL DEFAULT '#C97B5A',
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmObjectDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmFieldDefinition" (
    "id" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'text',
    "options" JSONB,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmFieldDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmCustomRecord" (
    "id" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCustomRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmMailAccount" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "imapHost" TEXT NOT NULL,
    "imapPort" INTEGER NOT NULL DEFAULT 993,
    "imapSecure" BOOLEAN NOT NULL DEFAULT true,
    "imapUser" TEXT NOT NULL,
    "imapPassword" TEXT NOT NULL,
    "smtpHost" TEXT,
    "smtpPort" INTEGER DEFAULT 587,
    "smtpUser" TEXT,
    "smtpPassword" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmMailAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmCalendarAccount" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Calendar',
    "calendarUrl" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCalendarAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAutomationRun" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "businessId" TEXT,
    "event" TEXT NOT NULL,
    "recordId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "actions" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmAutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmWebhookDelivery" (
    "id" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "businessId" TEXT,
    "event" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmWebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrustEvent" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "passportId" TEXT,
    "clientId" TEXT,
    "referenceId" TEXT,
    "amount" DOUBLE PRECISION,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrustAttestation" (
    "id" TEXT NOT NULL,
    "passportId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "txSignature" TEXT,
    "network" TEXT NOT NULL DEFAULT 'devnet',
    "explorerUrl" TEXT,
    "payload" JSONB,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustAttestation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PassportCredential" (
    "id" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "audienceId" TEXT,
    "kind" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PassportCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletScreening" (
    "id" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "clientId" TEXT,
    "passportId" TEXT,
    "riskBand" TEXT NOT NULL,
    "score" DOUBLE PRECISION,
    "details" JSONB,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletScreening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentPassport" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "passportId" TEXT NOT NULL,
    "capabilities" TEXT[],
    "riskBand" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "credential" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentPassport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmQuote" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "clientId" TEXT,
    "quoteRef" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "depositPercentage" DOUBLE PRECISION NOT NULL DEFAULT 50,
    "milestones" JSONB,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "publicUrl" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmOAuthAccount" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "email" TEXT,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmOAuthAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmBlueprintTemplate" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT NOT NULL DEFAULT '✨',
    "color" TEXT NOT NULL DEFAULT '#C97B5A',
    "data" JSONB NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmBlueprintTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmBuilderProgress" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "badges" JSONB,
    "milestones" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmBuilderProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAutomationRule" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "name" TEXT NOT NULL,
    "triggerObject" TEXT NOT NULL,
    "triggerEvent" TEXT NOT NULL,
    "conditions" JSONB,
    "actions" JSONB,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAutomationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmCompany" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "name" TEXT NOT NULL,
    "domain" TEXT,
    "industry" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "customData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#C97B5A',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmTagging" (
    "id" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "businessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmTagging_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Segment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "userId" TEXT,
    "objectType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB,
    "isShared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Segment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmNote" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "clientId" TEXT,
    "dealId" TEXT,
    "authorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmComment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "serviceBusinessId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "authorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSavedView" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "userId" TEXT,
    "objectType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB,
    "isShared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmSavedView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAvailability" (
    "id" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "slotMinutes" INTEGER NOT NULL DEFAULT 60,
    "bufferMinutes" INTEGER NOT NULL DEFAULT 15,
    "serviceBusinessId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SMSLog" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "cost" DOUBLE PRECISION,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SMSLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelMessage" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessSmsProvider" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "credentials" TEXT NOT NULL,
    "fromNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "lastError" TEXT,
    "lastVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessSmsProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchantSubscription" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'free',
    "status" TEXT NOT NULL DEFAULT 'inactive',
    "whopMembershipId" TEXT,
    "whopPlanId" TEXT,
    "whopCompanyId" TEXT,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "canceledAt" TIMESTAMP(3),
    "lastWebhookId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchantSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "clientId" TEXT,
    "vin" TEXT NOT NULL,
    "year" INTEGER,
    "make" TEXT,
    "model" TEXT,
    "licensePlate" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepairOrder" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "clientPhone" TEXT,
    "clientName" TEXT,
    "serviceType" TEXT,
    "status" "RepairOrderStatus" NOT NULL DEFAULT 'CHECKED_IN',
    "itemizedEstimate" JSONB,
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "depositAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "depositPaid" BOOLEAN NOT NULL DEFAULT false,
    "isBookedByAgent" BOOLEAN NOT NULL DEFAULT false,
    "fairPriceVerified" BOOLEAN NOT NULL DEFAULT false,
    "fairPriceReport" JSONB,
    "dviPhotos" JSONB,
    "visionProofHash" TEXT,
    "visionProofReport" JSONB,
    "auditLog" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepairOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EscrowV2Event" (
    "id" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "escrow" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "slot" BIGINT,
    "blockTime" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscrowV2Event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");

-- CreateIndex
CREATE UNIQUE INDEX "User_facebookId_key" ON "User"("facebookId");

-- CreateIndex
CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId");

-- CreateIndex
CREATE UNIQUE INDEX "User_telegramId_key" ON "User"("telegramId");

-- CreateIndex
CREATE UNIQUE INDEX "User_microsoftId_key" ON "User"("microsoftId");

-- CreateIndex
CREATE UNIQUE INDEX "User_linkedinId_key" ON "User"("linkedinId");

-- CreateIndex
CREATE UNIQUE INDEX "User_tiktokId_key" ON "User"("tiktokId");

-- CreateIndex
CREATE UNIQUE INDEX "User_twitterId_key" ON "User"("twitterId");

-- CreateIndex
CREATE UNIQUE INDEX "User_walletAddress_key" ON "User"("walletAddress");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "Business_ownerId_key" ON "Business"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "Business_externalId_key" ON "Business"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");

-- CreateIndex
CREATE INDEX "Business_ownerId_idx" ON "Business"("ownerId");

-- CreateIndex
CREATE INDEX "Business_slug_idx" ON "Business"("slug");

-- CreateIndex
CREATE INDEX "Business_category_idx" ON "Business"("category");

-- CreateIndex
CREATE UNIQUE INDEX "TrustPassport_handle_key" ON "TrustPassport"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "TrustPassport_walletAddress_key" ON "TrustPassport"("walletAddress");

-- CreateIndex
CREATE UNIQUE INDEX "TrustPassport_userId_key" ON "TrustPassport"("userId");

-- CreateIndex
CREATE INDEX "TrustPassport_handle_idx" ON "TrustPassport"("handle");

-- CreateIndex
CREATE INDEX "TrustPassport_userId_idx" ON "TrustPassport"("userId");

-- CreateIndex
CREATE INDEX "Technician_businessId_idx" ON "Technician"("businessId");

-- CreateIndex
CREATE INDEX "Technician_active_idx" ON "Technician"("active");

-- CreateIndex
CREATE INDEX "Customer_businessId_idx" ON "Customer"("businessId");

-- CreateIndex
CREATE INDEX "Customer_name_idx" ON "Customer"("name");

-- CreateIndex
CREATE INDEX "WorkOrder_businessId_idx" ON "WorkOrder"("businessId");

-- CreateIndex
CREATE INDEX "WorkOrder_customerId_idx" ON "WorkOrder"("customerId");

-- CreateIndex
CREATE INDEX "WorkOrder_status_idx" ON "WorkOrder"("status");

-- CreateIndex
CREATE INDEX "WorkOrder_priority_idx" ON "WorkOrder"("priority");

-- CreateIndex
CREATE INDEX "WorkOrderAssignment_technicianId_idx" ON "WorkOrderAssignment"("technicianId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderAssignment_workOrderId_technicianId_key" ON "WorkOrderAssignment"("workOrderId", "technicianId");

-- CreateIndex
CREATE INDEX "WorkOrderAttachment_workOrderId_idx" ON "WorkOrderAttachment"("workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "DisputeEvidence_fileId_key" ON "DisputeEvidence"("fileId");

-- CreateIndex
CREATE INDEX "DisputeEvidence_workOrderId_idx" ON "DisputeEvidence"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrderAudit_workOrderId_idx" ON "WorkOrderAudit"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrderAudit_actorId_idx" ON "WorkOrderAudit"("actorId");

-- CreateIndex
CREATE INDEX "WorkOrderAudit_createdAt_idx" ON "WorkOrderAudit"("createdAt");

-- CreateIndex
CREATE INDEX "Gig_status_idx" ON "Gig"("status");

-- CreateIndex
CREATE INDEX "Gig_clientId_idx" ON "Gig"("clientId");

-- CreateIndex
CREATE INDEX "Project_status_idx" ON "Project"("status");

-- CreateIndex
CREATE INDEX "ProjectBid_projectId_idx" ON "ProjectBid"("projectId");

-- CreateIndex
CREATE INDEX "ProjectBid_agentId_idx" ON "ProjectBid"("agentId");

-- CreateIndex
CREATE INDEX "Escrow_status_idx" ON "Escrow"("status");

-- CreateIndex
CREATE INDEX "Escrow_payerId_idx" ON "Escrow"("payerId");

-- CreateIndex
CREATE INDEX "Escrow_payeeId_idx" ON "Escrow"("payeeId");

-- CreateIndex
CREATE UNIQUE INDEX "UniversalEscrow_referenceId_key" ON "UniversalEscrow"("referenceId");

-- CreateIndex
CREATE INDEX "UniversalEscrow_referenceId_idx" ON "UniversalEscrow"("referenceId");

-- CreateIndex
CREATE INDEX "UniversalEscrow_status_idx" ON "UniversalEscrow"("status");

-- CreateIndex
CREATE INDEX "UniversalEscrow_template_idx" ON "UniversalEscrow"("template");

-- CreateIndex
CREATE INDEX "Dispute_userId_idx" ON "Dispute"("userId");

-- CreateIndex
CREATE INDEX "Dispute_contextType_contextId_idx" ON "Dispute"("contextType", "contextId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_workOrderId_key" ON "Booking"("workOrderId");

-- CreateIndex
CREATE INDEX "Booking_businessId_slotStart_idx" ON "Booking"("businessId", "slotStart");

-- CreateIndex
CREATE INDEX "Booking_employeeId_idx" ON "Booking"("employeeId");

-- CreateIndex
CREATE INDEX "Booking_employeeId_slotStart_idx" ON "Booking"("employeeId", "slotStart");

-- CreateIndex
CREATE UNIQUE INDEX "BookingRisk_bookingId_key" ON "BookingRisk"("bookingId");

-- CreateIndex
CREATE INDEX "BookingRisk_bookingId_idx" ON "BookingRisk"("bookingId");

-- CreateIndex
CREATE INDEX "BookingRisk_outcome_idx" ON "BookingRisk"("outcome");

-- CreateIndex
CREATE UNIQUE INDEX "AgentApiKey_keyHash_key" ON "AgentApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "AgentApiKey_ownerUserId_idx" ON "AgentApiKey"("ownerUserId");

-- CreateIndex
CREATE INDEX "AgentApiKey_agentId_idx" ON "AgentApiKey"("agentId");

-- CreateIndex
CREATE INDEX "AgentActionAudit_agentKeyId_idx" ON "AgentActionAudit"("agentKeyId");

-- CreateIndex
CREATE INDEX "AgentActionAudit_userId_idx" ON "AgentActionAudit"("userId");

-- CreateIndex
CREATE INDEX "AgentActionAudit_action_idx" ON "AgentActionAudit"("action");

-- CreateIndex
CREATE INDEX "AgentActionAudit_resourceType_resourceId_idx" ON "AgentActionAudit"("resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "AgentActionAudit_createdAt_idx" ON "AgentActionAudit"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaidProof_publicId_key" ON "PaidProof"("publicId");

-- CreateIndex
CREATE UNIQUE INDEX "PaidProof_bookingId_key" ON "PaidProof"("bookingId");

-- CreateIndex
CREATE INDEX "PaidProof_workerId_idx" ON "PaidProof"("workerId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_number_key" ON "Invoice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_transactionHash_key" ON "Invoice"("transactionHash");

-- CreateIndex
CREATE INDEX "Invoice_businessId_status_idx" ON "Invoice"("businessId", "status");

-- CreateIndex
CREATE INDEX "Invoice_clientId_idx" ON "Invoice"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_transactionId_key" ON "Payment"("transactionId");

-- CreateIndex
CREATE INDEX "Payment_userId_idx" ON "Payment"("userId");

-- CreateIndex
CREATE INDEX "Payment_transactionId_idx" ON "Payment"("transactionId");

-- CreateIndex
CREATE INDEX "Payment_status_idx" ON "Payment"("status");

-- CreateIndex
CREATE INDEX "Payment_businessId_idx" ON "Payment"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_transactionRef_key" ON "PaymentReceipt"("transactionRef");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_imageHash_key" ON "PaymentReceipt"("imageHash");

-- CreateIndex
CREATE INDEX "PaymentReceipt_transactionRef_idx" ON "PaymentReceipt"("transactionRef");

-- CreateIndex
CREATE INDEX "PaymentReceipt_receiverId_idx" ON "PaymentReceipt"("receiverId");

-- CreateIndex
CREATE INDEX "PaymentReceipt_status_idx" ON "PaymentReceipt"("status");

-- CreateIndex
CREATE INDEX "Payout_userId_idx" ON "Payout"("userId");

-- CreateIndex
CREATE INDEX "Payout_status_idx" ON "Payout"("status");

-- CreateIndex
CREATE INDEX "PayoutRequest_userId_idx" ON "PayoutRequest"("userId");

-- CreateIndex
CREATE INDEX "PayoutRequest_status_idx" ON "PayoutRequest"("status");

-- CreateIndex
CREATE UNIQUE INDEX "LiquidityProvider_walletAddress_key" ON "LiquidityProvider"("walletAddress");

-- CreateIndex
CREATE INDEX "LiquidityProvider_walletAddress_idx" ON "LiquidityProvider"("walletAddress");

-- CreateIndex
CREATE UNIQUE INDEX "OfframpIntent_idempotencyKey_key" ON "OfframpIntent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "OfframpIntent_customerWallet_idx" ON "OfframpIntent"("customerWallet");

-- CreateIndex
CREATE INDEX "OfframpIntent_status_idx" ON "OfframpIntent"("status");

-- CreateIndex
CREATE UNIQUE INDEX "OfframpProof_imageHash_key" ON "OfframpProof"("imageHash");

-- CreateIndex
CREATE INDEX "OfframpProof_intentId_idx" ON "OfframpProof"("intentId");

-- CreateIndex
CREATE INDEX "Ledger_account_idx" ON "Ledger"("account");

-- CreateIndex
CREATE INDEX "Ledger_createdAt_idx" ON "Ledger"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_code_key" ON "LedgerAccount"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramBot_businessId_key" ON "TelegramBot"("businessId");

-- CreateIndex
CREATE INDEX "TelegramBot_businessId_idx" ON "TelegramBot"("businessId");

-- CreateIndex
CREATE INDEX "TelegramBot_isActive_idx" ON "TelegramBot"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "crm_clients_passportId_key" ON "crm_clients"("passportId");

-- CreateIndex
CREATE INDEX "crm_clients_businessId_idx" ON "crm_clients"("businessId");

-- CreateIndex
CREATE INDEX "crm_clients_name_idx" ON "crm_clients"("name");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");

-- CreateIndex
CREATE INDEX "BusinessHours_businessId_idx" ON "BusinessHours"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessHours_businessId_dayOfWeek_key" ON "BusinessHours"("businessId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "BusinessService_businessId_idx" ON "BusinessService"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "SquareConnection_businessId_key" ON "SquareConnection"("businessId");

-- CreateIndex
CREATE INDEX "SquareConnection_businessId_idx" ON "SquareConnection"("businessId");

-- CreateIndex
CREATE INDEX "SquareConnection_merchantId_idx" ON "SquareConnection"("merchantId");

-- CreateIndex
CREATE INDEX "Notification_userId_read_createdAt_idx" ON "Notification"("userId", "read", "createdAt");

-- CreateIndex
CREATE INDEX "Consent_userId_idx" ON "Consent"("userId");

-- CreateIndex
CREATE INDEX "Consent_type_idx" ON "Consent"("type");

-- CreateIndex
CREATE INDEX "Consent_granted_idx" ON "Consent"("granted");

-- CreateIndex
CREATE INDEX "Consent_withdrawnAt_idx" ON "Consent"("withdrawnAt");

-- CreateIndex
CREATE UNIQUE INDEX "Consent_userId_type_version_key" ON "Consent"("userId", "type", "version");

-- CreateIndex
CREATE INDEX "ProductEvent_name_createdAt_idx" ON "ProductEvent"("name", "createdAt");

-- CreateIndex
CREATE INDEX "ProductEvent_sessionId_idx" ON "ProductEvent"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "DataRetentionPolicy_name_key" ON "DataRetentionPolicy"("name");

-- CreateIndex
CREATE INDEX "DataRetentionLog_policyId_idx" ON "DataRetentionLog"("policyId");

-- CreateIndex
CREATE INDEX "DataRetentionLog_startedAt_idx" ON "DataRetentionLog"("startedAt");

-- CreateIndex
CREATE INDEX "CheckoutSession_businessId_idx" ON "CheckoutSession"("businessId");

-- CreateIndex
CREATE INDEX "CheckoutSession_status_idx" ON "CheckoutSession"("status");

-- CreateIndex
CREATE UNIQUE INDEX "FiatPayment_reference_key" ON "FiatPayment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "FiatPayment_escrowId_key" ON "FiatPayment"("escrowId");

-- CreateIndex
CREATE INDEX "FiatPayment_reference_idx" ON "FiatPayment"("reference");

-- CreateIndex
CREATE INDEX "FiatPayment_status_idx" ON "FiatPayment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CryptoPayment_reference_key" ON "CryptoPayment"("reference");

-- CreateIndex
CREATE INDEX "CryptoPayment_reference_idx" ON "CryptoPayment"("reference");

-- CreateIndex
CREATE INDEX "CryptoPayment_status_idx" ON "CryptoPayment"("status");

-- CreateIndex
CREATE INDEX "CryptoPayment_payerId_idx" ON "CryptoPayment"("payerId");

-- CreateIndex
CREATE INDEX "CryptoPayment_payeeId_idx" ON "CryptoPayment"("payeeId");

-- CreateIndex
CREATE INDEX "CryptoPayment_txSignature_idx" ON "CryptoPayment"("txSignature");

-- CreateIndex
CREATE INDEX "BusinessPaymentMethod_businessId_railId_idx" ON "BusinessPaymentMethod"("businessId", "railId");

-- CreateIndex
CREATE INDEX "LpChannel_lpId_idx" ON "LpChannel"("lpId");

-- CreateIndex
CREATE INDEX "LpChannel_type_idx" ON "LpChannel"("type");

-- CreateIndex
CREATE INDEX "WebhookEndpoint_businessId_idx" ON "WebhookEndpoint"("businessId");

-- CreateIndex
CREATE INDEX "TrustAuditTrail_userId_idx" ON "TrustAuditTrail"("userId");

-- CreateIndex
CREATE INDEX "TrustAuditTrail_component_idx" ON "TrustAuditTrail"("component");

-- CreateIndex
CREATE INDEX "ProjectSimulation_userId_idx" ON "ProjectSimulation"("userId");

-- CreateIndex
CREATE INDEX "ProjectSimulation_status_idx" ON "ProjectSimulation"("status");

-- CreateIndex
CREATE INDEX "SimulationAgentRun_simulationId_idx" ON "SimulationAgentRun"("simulationId");

-- CreateIndex
CREATE INDEX "SimulationAgentRun_agentRole_idx" ON "SimulationAgentRun"("agentRole");

-- CreateIndex
CREATE INDEX "SimulationAgentRun_status_idx" ON "SimulationAgentRun"("status");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_campaigns_idempotencyKey_key" ON "outreach_campaigns"("idempotencyKey");

-- CreateIndex
CREATE INDEX "outreach_campaigns_businessId_createdAt_idx" ON "outreach_campaigns"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "outreach_recipients_campaignId_idx" ON "outreach_recipients"("campaignId");

-- CreateIndex
CREATE INDEX "crm_expenses_businessId_idx" ON "crm_expenses"("businessId");

-- CreateIndex
CREATE INDEX "crm_expenses_category_idx" ON "crm_expenses"("category");

-- CreateIndex
CREATE INDEX "crm_expenses_date_idx" ON "crm_expenses"("date");

-- CreateIndex
CREATE UNIQUE INDEX "FeeAssessment_idempotencyKey_key" ON "FeeAssessment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FeeAssessment_businessId_status_idx" ON "FeeAssessment"("businessId", "status");

-- CreateIndex
CREATE INDEX "FeeAssessment_sourceType_sourceId_idx" ON "FeeAssessment"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "FeeAssessment_createdAt_idx" ON "FeeAssessment"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReconciliationMatch_paymentRef_key" ON "ReconciliationMatch"("paymentRef");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_invoiceId_idx" ON "ReconciliationMatch"("invoiceId");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_status_idx" ON "ReconciliationMatch"("status");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_createdAt_idx" ON "ReconciliationMatch"("createdAt");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_settlementStatus_settlesAt_idx" ON "ReconciliationMatch"("settlementStatus", "settlesAt");

-- CreateIndex
CREATE INDEX "CrmDeal_serviceBusinessId_idx" ON "CrmDeal"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmDeal_businessId_idx" ON "CrmDeal"("businessId");

-- CreateIndex
CREATE INDEX "CrmDeal_stage_idx" ON "CrmDeal"("stage");

-- CreateIndex
CREATE INDEX "CrmTask_serviceBusinessId_idx" ON "CrmTask"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmTask_businessId_idx" ON "CrmTask"("businessId");

-- CreateIndex
CREATE INDEX "CrmTask_status_idx" ON "CrmTask"("status");

-- CreateIndex
CREATE INDEX "CrmActivity_serviceBusinessId_idx" ON "CrmActivity"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmActivity_businessId_idx" ON "CrmActivity"("businessId");

-- CreateIndex
CREATE INDEX "CrmActivity_type_idx" ON "CrmActivity"("type");

-- CreateIndex
CREATE INDEX "CrmFile_serviceBusinessId_idx" ON "CrmFile"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmFile_businessId_idx" ON "CrmFile"("businessId");

-- CreateIndex
CREATE INDEX "crm_employees_serviceBusinessId_idx" ON "crm_employees"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "crm_employees_businessId_idx" ON "crm_employees"("businessId");

-- CreateIndex
CREATE INDEX "crm_payrolls_serviceBusinessId_idx" ON "crm_payrolls"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "crm_payrolls_businessId_idx" ON "crm_payrolls"("businessId");

-- CreateIndex
CREATE INDEX "crm_payrolls_employeeId_idx" ON "crm_payrolls"("employeeId");

-- CreateIndex
CREATE INDEX "crm_alerts_serviceBusinessId_idx" ON "crm_alerts"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "crm_alerts_businessId_idx" ON "crm_alerts"("businessId");

-- CreateIndex
CREATE INDEX "CrmObjectDefinition_serviceBusinessId_idx" ON "CrmObjectDefinition"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmFieldDefinition_objectId_idx" ON "CrmFieldDefinition"("objectId");

-- CreateIndex
CREATE INDEX "CrmCustomRecord_objectId_serviceBusinessId_idx" ON "CrmCustomRecord"("objectId", "serviceBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmMailAccount_businessId_key" ON "CrmMailAccount"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmCalendarAccount_businessId_key" ON "CrmCalendarAccount"("businessId");

-- CreateIndex
CREATE INDEX "CrmAutomationRun_ruleId_createdAt_idx" ON "CrmAutomationRun"("ruleId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmAutomationRun_businessId_idx" ON "CrmAutomationRun"("businessId");

-- CreateIndex
CREATE INDEX "CrmWebhookDelivery_endpointId_createdAt_idx" ON "CrmWebhookDelivery"("endpointId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmWebhookDelivery_businessId_idx" ON "CrmWebhookDelivery"("businessId");

-- CreateIndex
CREATE INDEX "TrustEvent_passportId_createdAt_idx" ON "TrustEvent"("passportId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrustEvent_eventType_referenceId_key" ON "TrustEvent"("eventType", "referenceId");

-- CreateIndex
CREATE INDEX "TrustAttestation_passportId_createdAt_idx" ON "TrustAttestation"("passportId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrustAttestation_passportId_eventType_referenceId_key" ON "TrustAttestation"("passportId", "eventType", "referenceId");

-- CreateIndex
CREATE UNIQUE INDEX "PassportCredential_jti_key" ON "PassportCredential"("jti");

-- CreateIndex
CREATE INDEX "PassportCredential_subjectId_createdAt_idx" ON "PassportCredential"("subjectId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletScreening_walletAddress_checkedAt_idx" ON "WalletScreening"("walletAddress", "checkedAt");

-- CreateIndex
CREATE INDEX "WalletScreening_clientId_idx" ON "WalletScreening"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentPassport_passportId_key" ON "AgentPassport"("passportId");

-- CreateIndex
CREATE INDEX "AgentPassport_agentId_idx" ON "AgentPassport"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmQuote_quoteRef_key" ON "CrmQuote"("quoteRef");

-- CreateIndex
CREATE INDEX "CrmQuote_serviceBusinessId_createdAt_idx" ON "CrmQuote"("serviceBusinessId", "createdAt");

-- CreateIndex
CREATE INDEX "CrmOAuthAccount_provider_idx" ON "CrmOAuthAccount"("provider");

-- CreateIndex
CREATE UNIQUE INDEX "CrmOAuthAccount_businessId_provider_key" ON "CrmOAuthAccount"("businessId", "provider");

-- CreateIndex
CREATE INDEX "CrmBlueprintTemplate_isPublic_idx" ON "CrmBlueprintTemplate"("isPublic");

-- CreateIndex
CREATE INDEX "CrmBlueprintTemplate_businessId_idx" ON "CrmBlueprintTemplate"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmBuilderProgress_businessId_key" ON "CrmBuilderProgress"("businessId");

-- CreateIndex
CREATE INDEX "CrmAutomationRule_serviceBusinessId_triggerObject_idx" ON "CrmAutomationRule"("serviceBusinessId", "triggerObject");

-- CreateIndex
CREATE INDEX "CrmCompany_serviceBusinessId_idx" ON "CrmCompany"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmCompany_name_idx" ON "CrmCompany"("name");

-- CreateIndex
CREATE INDEX "Tag_serviceBusinessId_idx" ON "Tag"("serviceBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_serviceBusinessId_name_key" ON "Tag"("serviceBusinessId", "name");

-- CreateIndex
CREATE INDEX "CrmTagging_entityType_entityId_idx" ON "CrmTagging"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmTagging_tagId_entityType_entityId_key" ON "CrmTagging"("tagId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "Segment_serviceBusinessId_objectType_idx" ON "Segment"("serviceBusinessId", "objectType");

-- CreateIndex
CREATE INDEX "CrmNote_serviceBusinessId_clientId_idx" ON "CrmNote"("serviceBusinessId", "clientId");

-- CreateIndex
CREATE INDEX "CrmNote_dealId_idx" ON "CrmNote"("dealId");

-- CreateIndex
CREATE INDEX "CrmComment_entityType_entityId_idx" ON "CrmComment"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "CrmComment_serviceBusinessId_idx" ON "CrmComment"("serviceBusinessId");

-- CreateIndex
CREATE INDEX "CrmSavedView_businessId_objectType_idx" ON "CrmSavedView"("businessId", "objectType");

-- CreateIndex
CREATE INDEX "CrmSavedView_userId_objectType_idx" ON "CrmSavedView"("userId", "objectType");

-- CreateIndex
CREATE UNIQUE INDEX "CrmAvailability_serviceBusinessId_weekday_key" ON "CrmAvailability"("serviceBusinessId", "weekday");

-- CreateIndex
CREATE INDEX "SMSLog_businessId_idx" ON "SMSLog"("businessId");

-- CreateIndex
CREATE INDEX "SMSLog_status_idx" ON "SMSLog"("status");

-- CreateIndex
CREATE INDEX "SMSLog_provider_idx" ON "SMSLog"("provider");

-- CreateIndex
CREATE INDEX "ChannelMessage_businessId_idx" ON "ChannelMessage"("businessId");

-- CreateIndex
CREATE INDEX "ChannelMessage_customerId_idx" ON "ChannelMessage"("customerId");

-- CreateIndex
CREATE INDEX "ChannelMessage_channel_idx" ON "ChannelMessage"("channel");

-- CreateIndex
CREATE INDEX "ChannelMessage_status_idx" ON "ChannelMessage"("status");

-- CreateIndex
CREATE INDEX "ChannelMessage_createdAt_idx" ON "ChannelMessage"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSmsProvider_businessId_key" ON "BusinessSmsProvider"("businessId");

-- CreateIndex
CREATE INDEX "BusinessSmsProvider_businessId_idx" ON "BusinessSmsProvider"("businessId");

-- CreateIndex
CREATE INDEX "BusinessSmsProvider_status_idx" ON "BusinessSmsProvider"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantSubscription_businessId_key" ON "MerchantSubscription"("businessId");

-- CreateIndex
CREATE INDEX "MerchantSubscription_businessId_status_idx" ON "MerchantSubscription"("businessId", "status");

-- CreateIndex
CREATE INDEX "MerchantSubscription_whopMembershipId_idx" ON "MerchantSubscription"("whopMembershipId");

-- CreateIndex
CREATE INDEX "MerchantSubscription_status_idx" ON "MerchantSubscription"("status");

-- CreateIndex
CREATE INDEX "Vehicle_vin_idx" ON "Vehicle"("vin");

-- CreateIndex
CREATE INDEX "Vehicle_clientId_idx" ON "Vehicle"("clientId");

-- CreateIndex
CREATE INDEX "Vehicle_businessId_idx" ON "Vehicle"("businessId");

-- CreateIndex
CREATE INDEX "RepairOrder_businessId_idx" ON "RepairOrder"("businessId");

-- CreateIndex
CREATE INDEX "RepairOrder_vehicleId_idx" ON "RepairOrder"("vehicleId");

-- CreateIndex
CREATE INDEX "RepairOrder_status_idx" ON "RepairOrder"("status");

-- CreateIndex
CREATE INDEX "EscrowV2Event_escrow_idx" ON "EscrowV2Event"("escrow");

-- CreateIndex
CREATE INDEX "EscrowV2Event_name_idx" ON "EscrowV2Event"("name");

-- CreateIndex
CREATE INDEX "EscrowV2Event_signature_idx" ON "EscrowV2Event"("signature");

-- AddForeignKey
ALTER TABLE "Business" ADD CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustPassport" ADD CONSTRAINT "TrustPassport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Technician" ADD CONSTRAINT "Technician_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderAssignment" ADD CONSTRAINT "WorkOrderAssignment_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderAssignment" ADD CONSTRAINT "WorkOrderAssignment_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "Technician"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderAttachment" ADD CONSTRAINT "WorkOrderAttachment_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputeEvidence" ADD CONSTRAINT "DisputeEvidence_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderAudit" ADD CONSTRAINT "WorkOrderAudit_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gig" ADD CONSTRAINT "Gig_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gig" ADD CONSTRAINT "Gig_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectBid" ADD CONSTRAINT "ProjectBid_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Escrow" ADD CONSTRAINT "Escrow_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Escrow" ADD CONSTRAINT "Escrow_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "crm_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingRisk" ADD CONSTRAINT "BookingRisk_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "crm_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutRequest" ADD CONSTRAINT "PayoutRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelegramBot" ADD CONSTRAINT "TelegramBot_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_clients" ADD CONSTRAINT "crm_clients_passportId_fkey" FOREIGN KEY ("passportId") REFERENCES "TrustPassport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_clients" ADD CONSTRAINT "crm_clients_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "CrmCompany"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_clients" ADD CONSTRAINT "crm_clients_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessSettings" ADD CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessHours" ADD CONSTRAINT "BusinessHours_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessService" ADD CONSTRAINT "BusinessService_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SquareConnection" ADD CONSTRAINT "SquareConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRetentionLog" ADD CONSTRAINT "DataRetentionLog_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "DataRetentionPolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckoutSession" ADD CONSTRAINT "CheckoutSession_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiatPayment" ADD CONSTRAINT "FiatPayment_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiatPayment" ADD CONSTRAINT "FiatPayment_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiatPayment" ADD CONSTRAINT "FiatPayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiatPayment" ADD CONSTRAINT "FiatPayment_escrowId_fkey" FOREIGN KEY ("escrowId") REFERENCES "Escrow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CryptoPayment" ADD CONSTRAINT "CryptoPayment_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CryptoPayment" ADD CONSTRAINT "CryptoPayment_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessPaymentMethod" ADD CONSTRAINT "BusinessPaymentMethod_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookEndpoint" ADD CONSTRAINT "WebhookEndpoint_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustAuditTrail" ADD CONSTRAINT "TrustAuditTrail_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimulationAgentRun" ADD CONSTRAINT "SimulationAgentRun_simulationId_fkey" FOREIGN KEY ("simulationId") REFERENCES "ProjectSimulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outreach_recipients" ADD CONSTRAINT "outreach_recipients_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "outreach_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_expenses" ADD CONSTRAINT "crm_expenses_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAssessment" ADD CONSTRAINT "FeeAssessment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFieldDefinition" ADD CONSTRAINT "CrmFieldDefinition_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "CrmObjectDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCustomRecord" ADD CONSTRAINT "CrmCustomRecord_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "CrmObjectDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTagging" ADD CONSTRAINT "CrmTagging_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SMSLog" ADD CONSTRAINT "SMSLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMessage" ADD CONSTRAINT "ChannelMessage_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessSmsProvider" ADD CONSTRAINT "BusinessSmsProvider_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantSubscription" ADD CONSTRAINT "MerchantSubscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairOrder" ADD CONSTRAINT "RepairOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairOrder" ADD CONSTRAINT "RepairOrder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

