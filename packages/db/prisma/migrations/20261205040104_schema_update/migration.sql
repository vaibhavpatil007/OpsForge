-- CreateEnum
CREATE TYPE "QuestionFormat" AS ENUM ('MULTIPLE_CHOICE', 'EXPLAIN_OUTPUT', 'TROUBLESHOOTING', 'SCENARIO', 'COMMAND_LINE', 'CONFIG_DEBUG', 'ARCHITECTURE', 'PERFORMANCE', 'SECURITY', 'INCIDENT');

-- CreateEnum
CREATE TYPE "InterviewLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'SENIOR');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ContentOrigin" AS ENUM ('ORIGINAL', 'ADAPTED_FROM_SOURCE', 'AI_DRAFT');

-- CreateTable
CREATE TABLE "InterviewQuestion" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "topics" TEXT[],
    "format" "QuestionFormat" NOT NULL,
    "difficulty" "Difficulty" NOT NULL,
    "level" "InterviewLevel" NOT NULL,
    "title" TEXT NOT NULL,
    "scenarioMd" TEXT NOT NULL DEFAULT '',
    "promptMd" TEXT NOT NULL,
    "options" JSONB,
    "correctOptionId" TEXT,
    "referenceAnswerMd" TEXT NOT NULL,
    "explanationMd" TEXT NOT NULL DEFAULT '',
    "keyPoints" JSONB NOT NULL DEFAULT '[]',
    "hints" TEXT[],
    "relatedLabSlugs" TEXT[],
    "practicalLabSlug" TEXT,
    "timeMinutes" INTEGER NOT NULL DEFAULT 5,
    "sources" JSONB NOT NULL DEFAULT '[]',
    "origin" "ContentOrigin" NOT NULL DEFAULT 'ORIGINAL',
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "publishAt" TIMESTAMP(3),
    "weekKey" TEXT,
    "contentHash" TEXT NOT NULL,
    "similarToId" TEXT,
    "similarity" DOUBLE PRECISION,
    "researchItemId" TEXT,
    "reviewNotes" TEXT,
    "docsVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InterviewQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "sessionId" TEXT,
    "mode" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "selectedOptionId" TEXT,
    "score" INTEGER NOT NULL,
    "evaluator" TEXT NOT NULL,
    "evaluation" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterviewAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" "InterviewLevel" NOT NULL,
    "track" TEXT NOT NULL,
    "questionIds" TEXT[],
    "currentIndex" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "InterviewSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchSource" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "official" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),

    CONSTRAINT "ResearchSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchItem" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "excerpt" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchRun" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "itemsFound" INTEGER NOT NULL DEFAULT 0,
    "draftsCreated" INTEGER NOT NULL DEFAULT 0,
    "log" TEXT NOT NULL DEFAULT '',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ResearchRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InterviewQuestion_slug_key" ON "InterviewQuestion"("slug");

-- CreateIndex
CREATE INDEX "InterviewQuestion_status_publishAt_idx" ON "InterviewQuestion"("status", "publishAt");

-- CreateIndex
CREATE INDEX "InterviewQuestion_weekKey_idx" ON "InterviewQuestion"("weekKey");

-- CreateIndex
CREATE INDEX "InterviewQuestion_contentHash_idx" ON "InterviewQuestion"("contentHash");

-- CreateIndex
CREATE INDEX "InterviewAttempt_userId_createdAt_idx" ON "InterviewAttempt"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "InterviewAttempt_questionId_idx" ON "InterviewAttempt"("questionId");

-- CreateIndex
CREATE INDEX "InterviewSession_userId_status_idx" ON "InterviewSession"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchSource_key_key" ON "ResearchSource"("key");

-- CreateIndex
CREATE INDEX "ResearchItem_status_idx" ON "ResearchItem"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchItem_sourceId_externalId_key" ON "ResearchItem"("sourceId", "externalId");

-- AddForeignKey
ALTER TABLE "InterviewQuestion" ADD CONSTRAINT "InterviewQuestion_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "TechnologyDomain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewAttempt" ADD CONSTRAINT "InterviewAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewAttempt" ADD CONSTRAINT "InterviewAttempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "InterviewQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewAttempt" ADD CONSTRAINT "InterviewAttempt_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InterviewSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewSession" ADD CONSTRAINT "InterviewSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchItem" ADD CONSTRAINT "ResearchItem_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ResearchSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
