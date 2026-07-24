-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "passcodeHash" TEXT,
    "tasksJson" TEXT NOT NULL,
    "kickoff" TEXT NOT NULL,
    "infoJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
