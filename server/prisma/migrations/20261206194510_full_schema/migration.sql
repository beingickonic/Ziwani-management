-- CreateTable
CREATE TABLE "House" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Flock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchCode" TEXT NOT NULL,
    "breed" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "dateOfBirth" DATETIME NOT NULL,
    "initialCount" INTEGER NOT NULL,
    "currentCount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "houseId" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Flock_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WeightRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flockId" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "avgWeightGrams" INTEGER NOT NULL,
    "sampleSize" INTEGER NOT NULL,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WeightRecord_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WeightRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MortalityRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flockId" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "count" INTEGER NOT NULL,
    "cause" TEXT,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MortalityRecord_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MortalityRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EggCollection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "houseId" TEXT NOT NULL,
    "flockId" TEXT,
    "collectedDate" DATETIME NOT NULL,
    "totalEggs" INTEGER NOT NULL,
    "fertileEggs" INTEGER NOT NULL DEFAULT 0,
    "brokenEggs" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EggCollection_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EggCollection_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EggCollection_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IncubationBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchCode" TEXT NOT NULL,
    "flockId" TEXT,
    "eggsSet" INTEGER NOT NULL,
    "setDate" DATETIME NOT NULL,
    "expectedHatchDate" DATETIME NOT NULL,
    "hatchedCount" INTEGER,
    "infertileCount" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'INCUBATING',
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IncubationBatch_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IncubationBatch_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FeedStock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "feedType" TEXT NOT NULL,
    "quantityKg" REAL NOT NULL DEFAULT 0,
    "reorderLevelKg" REAL NOT NULL DEFAULT 0,
    "unitCostKes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "FeedUsage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "feedStockId" TEXT NOT NULL,
    "houseId" TEXT,
    "flockId" TEXT,
    "quantityKg" REAL NOT NULL,
    "usedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FeedUsage_feedStockId_fkey" FOREIGN KEY ("feedStockId") REFERENCES "FeedStock" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FeedUsage_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FeedUsage_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FeedUsage_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FeedRestock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "feedStockId" TEXT NOT NULL,
    "supplierId" TEXT,
    "quantityKg" REAL NOT NULL,
    "totalCostKes" INTEGER NOT NULL,
    "restockedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "financeEntryId" TEXT,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FeedRestock_feedStockId_fkey" FOREIGN KEY ("feedStockId") REFERENCES "FeedStock" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FeedRestock_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FeedRestock_financeEntryId_fkey" FOREIGN KEY ("financeEntryId") REFERENCES "FinanceEntry" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FeedRestock_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MedicineStock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" REAL NOT NULL DEFAULT 0,
    "reorderLevel" REAL NOT NULL DEFAULT 0,
    "expiryDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Vaccination" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flockId" TEXT NOT NULL,
    "houseId" TEXT,
    "medicineId" TEXT,
    "vaccineName" TEXT NOT NULL,
    "scheduledDate" DATETIME NOT NULL,
    "administeredAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'UPCOMING',
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Vaccination_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Vaccination_houseId_fkey" FOREIGN KEY ("houseId") REFERENCES "House" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Vaccination_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "MedicineStock" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Vaccination_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DiseaseRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flockId" TEXT NOT NULL,
    "medicineId" TEXT,
    "diagnosis" TEXT NOT NULL,
    "affectedCount" INTEGER NOT NULL,
    "treatmentNotes" TEXT,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DiseaseRecord_flockId_fkey" FOREIGN KEY ("flockId") REFERENCES "Flock" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DiseaseRecord_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "MedicineStock" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DiseaseRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "category" TEXT NOT NULL,
    "rating" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SupplierDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "supplierId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "itemsSummary" TEXT NOT NULL,
    "totalAmountKes" INTEGER NOT NULL,
    "deliveredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rating" INTEGER,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupplierDelivery_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupplierDelivery_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SupplierPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "supplierId" TEXT NOT NULL,
    "supplierDeliveryId" TEXT,
    "amountKes" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "paidAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "financeEntryId" TEXT,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupplierPayment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupplierPayment_supplierDeliveryId_fkey" FOREIGN KEY ("supplierDeliveryId") REFERENCES "SupplierDelivery" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SupplierPayment_financeEntryId_fkey" FOREIGN KEY ("financeEntryId") REFERENCES "FinanceEntry" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SupplierPayment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FinanceEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "entryDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceType" TEXT NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinanceEntry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FinanceCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FinanceEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "details" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FarmSettings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "farmName" TEXT NOT NULL DEFAULT 'Ziwani Farm',
    "location" TEXT NOT NULL DEFAULT 'Thika',
    "lowFeedThresholdDays" INTEGER NOT NULL DEFAULT 3,
    "loyaltyPointsPerKes" INTEGER NOT NULL DEFAULT 100,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "town" TEXT NOT NULL,
    "address" TEXT,
    "loyaltyPoints" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Customer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "totalAmountKes" INTEGER NOT NULL,
    "scheduledFor" DATETIME,
    "deliveredAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'units',
    "unitPriceKes" INTEGER NOT NULL,
    "lineTotalKes" INTEGER NOT NULL,
    CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "amountKes" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "confirmedById" TEXT,
    "confirmedAt" DATETIME,
    "financeEntryId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Payment_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Payment_financeEntryId_fkey" FOREIGN KEY ("financeEntryId") REFERENCES "FinanceEntry" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "discountPercent" INTEGER,
    "validFrom" DATETIME NOT NULL,
    "validTo" DATETIME NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plate" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "capacityNotes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DriverProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "licenseNumber" TEXT,
    "phone" TEXT NOT NULL,
    "defaultVehicleId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DriverProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DriverProfile_defaultVehicleId_fkey" FOREIGN KEY ("defaultVehicleId") REFERENCES "Vehicle" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "assignedById" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
    "scheduledFor" DATETIME NOT NULL,
    "loadedAt" DATETIME,
    "startedAt" DATETIME,
    "deliveredAt" DATETIME,
    "recipientName" TEXT,
    "failedReason" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Delivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Delivery_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Delivery_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Delivery_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "House_code_key" ON "House"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Flock_batchCode_key" ON "Flock"("batchCode");

-- CreateIndex
CREATE INDEX "Flock_houseId_idx" ON "Flock"("houseId");

-- CreateIndex
CREATE INDEX "Flock_status_category_idx" ON "Flock"("status", "category");

-- CreateIndex
CREATE INDEX "WeightRecord_flockId_recordedAt_idx" ON "WeightRecord"("flockId", "recordedAt");

-- CreateIndex
CREATE INDEX "MortalityRecord_flockId_recordedAt_idx" ON "MortalityRecord"("flockId", "recordedAt");

-- CreateIndex
CREATE INDEX "EggCollection_collectedDate_idx" ON "EggCollection"("collectedDate");

-- CreateIndex
CREATE INDEX "EggCollection_flockId_idx" ON "EggCollection"("flockId");

-- CreateIndex
CREATE UNIQUE INDEX "EggCollection_houseId_collectedDate_key" ON "EggCollection"("houseId", "collectedDate");

-- CreateIndex
CREATE UNIQUE INDEX "IncubationBatch_batchCode_key" ON "IncubationBatch"("batchCode");

-- CreateIndex
CREATE INDEX "IncubationBatch_status_expectedHatchDate_idx" ON "IncubationBatch"("status", "expectedHatchDate");

-- CreateIndex
CREATE UNIQUE INDEX "FeedStock_name_key" ON "FeedStock"("name");

-- CreateIndex
CREATE INDEX "FeedUsage_feedStockId_usedAt_idx" ON "FeedUsage"("feedStockId", "usedAt");

-- CreateIndex
CREATE INDEX "FeedUsage_houseId_idx" ON "FeedUsage"("houseId");

-- CreateIndex
CREATE INDEX "FeedUsage_flockId_idx" ON "FeedUsage"("flockId");

-- CreateIndex
CREATE UNIQUE INDEX "FeedRestock_financeEntryId_key" ON "FeedRestock"("financeEntryId");

-- CreateIndex
CREATE INDEX "FeedRestock_feedStockId_restockedAt_idx" ON "FeedRestock"("feedStockId", "restockedAt");

-- CreateIndex
CREATE INDEX "FeedRestock_supplierId_idx" ON "FeedRestock"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "MedicineStock_name_key" ON "MedicineStock"("name");

-- CreateIndex
CREATE INDEX "MedicineStock_expiryDate_idx" ON "MedicineStock"("expiryDate");

-- CreateIndex
CREATE INDEX "Vaccination_status_scheduledDate_idx" ON "Vaccination"("status", "scheduledDate");

-- CreateIndex
CREATE INDEX "Vaccination_flockId_idx" ON "Vaccination"("flockId");

-- CreateIndex
CREATE INDEX "Vaccination_houseId_idx" ON "Vaccination"("houseId");

-- CreateIndex
CREATE INDEX "DiseaseRecord_flockId_recordedAt_idx" ON "DiseaseRecord"("flockId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_name_key" ON "Supplier"("name");

-- CreateIndex
CREATE INDEX "SupplierDelivery_supplierId_deliveredAt_idx" ON "SupplierDelivery"("supplierId", "deliveredAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierPayment_financeEntryId_key" ON "SupplierPayment"("financeEntryId");

-- CreateIndex
CREATE INDEX "SupplierPayment_supplierId_paidAt_idx" ON "SupplierPayment"("supplierId", "paidAt");

-- CreateIndex
CREATE INDEX "FinanceEntry_type_entryDate_idx" ON "FinanceEntry"("type", "entryDate");

-- CreateIndex
CREATE INDEX "FinanceEntry_categoryId_idx" ON "FinanceEntry"("categoryId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_userId_key" ON "Customer"("userId");

-- CreateIndex
CREATE INDEX "Customer_status_town_idx" ON "Customer"("status", "town");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE INDEX "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_status_scheduledFor_idx" ON "Order"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_financeEntryId_key" ON "Payment"("financeEntryId");

-- CreateIndex
CREATE INDEX "Payment_orderId_confirmed_idx" ON "Payment"("orderId", "confirmed");

-- CreateIndex
CREATE INDEX "Offer_isActive_validTo_idx" ON "Offer"("isActive", "validTo");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_plate_key" ON "Vehicle"("plate");

-- CreateIndex
CREATE UNIQUE INDEX "DriverProfile_userId_key" ON "DriverProfile"("userId");

-- CreateIndex
CREATE INDEX "Delivery_driverId_status_scheduledFor_idx" ON "Delivery"("driverId", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "Delivery_orderId_status_idx" ON "Delivery"("orderId", "status");

-- CreateIndex
CREATE INDEX "Delivery_status_scheduledFor_idx" ON "Delivery"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");
