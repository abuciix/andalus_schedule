-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "passcodeHash" TEXT,
    "tasksJson" TEXT NOT NULL,
    "kickoff" TEXT NOT NULL,
    "infoJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

