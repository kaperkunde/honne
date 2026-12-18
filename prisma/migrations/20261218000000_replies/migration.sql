-- CreateTable
CREATE TABLE `ReplyThread` (
    `answerId` VARCHAR(36) NOT NULL,
    `lookupHash` VARBINARY(32) NOT NULL,
    `ownCopy` BLOB NOT NULL,
    `mailTag` VARBINARY(32) NOT NULL,
    `closedAt` DATETIME(0) NULL,
    `endedBySender` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `ReplyThread_lookupHash_key`(`lookupHash`),
    PRIMARY KEY (`answerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReplyMessage` (
    `id` VARCHAR(36) NOT NULL,
    `answerId` VARCHAR(36) NOT NULL,
    `fromAsker` BOOLEAN NOT NULL,
    `ciphertext` BLOB NOT NULL,
    `createdAt` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `readAt` DATETIME(3) NULL,

    INDEX `ReplyMessage_answerId_createdAt_idx`(`answerId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ReplyThread` ADD CONSTRAINT `ReplyThread_answerId_fkey` FOREIGN KEY (`answerId`) REFERENCES `Answer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReplyMessage` ADD CONSTRAINT `ReplyMessage_answerId_fkey` FOREIGN KEY (`answerId`) REFERENCES `ReplyThread`(`answerId`) ON DELETE CASCADE ON UPDATE CASCADE;
