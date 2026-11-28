-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('WISHLIST', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'ACCEPTED', 'REJECTED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cv_data" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "judul" TEXT NOT NULL DEFAULT 'CV Saya',
    "nama_lengkap" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "telepon" TEXT,
    "alamat" TEXT,
    "linkedin_url" TEXT,
    "portfolio_url" TEXT,
    "ringkasan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cv_data_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "education" (
    "id" TEXT NOT NULL,
    "cv_id" TEXT NOT NULL,
    "institusi" TEXT NOT NULL,
    "jenjang" TEXT NOT NULL,
    "jurusan" TEXT,
    "ipk" DECIMAL(3,2),
    "tahun_mulai" INTEGER NOT NULL,
    "tahun_selesai" INTEGER,
    "deskripsi" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "education_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experience" (
    "id" TEXT NOT NULL,
    "cv_id" TEXT NOT NULL,
    "perusahaan" TEXT NOT NULL,
    "posisi" TEXT NOT NULL,
    "lokasi" TEXT,
    "tanggal_mulai" DATE NOT NULL,
    "tanggal_selesai" DATE,
    "deskripsi" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "experience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skills" (
    "id" TEXT NOT NULL,
    "cv_id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "level" TEXT,
    "kategori" TEXT,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_applications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "cv_id" TEXT,
    "nama_perusahaan" TEXT NOT NULL,
    "posisi" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'APPLIED',
    "tanggal_lamar" DATE NOT NULL,
    "link_lowongan" TEXT,
    "catatan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "cv_data_user_id_idx" ON "cv_data"("user_id");

-- CreateIndex
CREATE INDEX "education_cv_id_idx" ON "education"("cv_id");

-- CreateIndex
CREATE INDEX "experience_cv_id_idx" ON "experience"("cv_id");

-- CreateIndex
CREATE INDEX "skills_cv_id_idx" ON "skills"("cv_id");

-- CreateIndex
CREATE INDEX "job_applications_user_id_status_idx" ON "job_applications"("user_id", "status");

-- CreateIndex
CREATE INDEX "job_applications_user_id_tanggal_lamar_idx" ON "job_applications"("user_id", "tanggal_lamar");

-- AddForeignKey
ALTER TABLE "cv_data" ADD CONSTRAINT "cv_data_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "education" ADD CONSTRAINT "education_cv_id_fkey" FOREIGN KEY ("cv_id") REFERENCES "cv_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experience" ADD CONSTRAINT "experience_cv_id_fkey" FOREIGN KEY ("cv_id") REFERENCES "cv_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skills" ADD CONSTRAINT "skills_cv_id_fkey" FOREIGN KEY ("cv_id") REFERENCES "cv_data"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_cv_id_fkey" FOREIGN KEY ("cv_id") REFERENCES "cv_data"("id") ON DELETE SET NULL ON UPDATE CASCADE;
