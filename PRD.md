# Product Requirements Document (PRD)
## Sistem Reservasi Hotel Mini — Cloud-Ready Multi-Tier Application

### 1. Ringkasan Proyek
Aplikasi **Sistem Reservasi Hotel Mini** adalah aplikasi web berlapis (*multi-tier*) yang dibangun untuk memenuhi praktikum Cloud Computing (BTIW-050). Aplikasi ini harus berjalan mulus secara lokal menggunakan Docker Compose (Modul 5) dan dirancang *cloud-ready* (stateless, berbasis environment variable, dan mendukung IAM Role) agar dapat langsung di-deploy ke AWS (VPC, ALB, Auto-Scaling Group, RDS Multi-AZ, dan S3) pada Modul 6–8 tanpa perubahan kode besar.

---

### 2. Tech Stack & Batasan Teknis
* **Frontend & Reverse Proxy:** Nginx (`nginx:alpine`) menyajikan aset statis (HTML, CSS, Vanilla JS) dan meneruskan trafik `/api/*` serta `/health` ke Backend.
* **Backend API:** Node.js (Express.js) + driver PostgreSQL (`pg`).
  * *Batasan:* Hindari ORM berat (seperti Prisma/TypeORM) atau dependensi yang tidak perlu agar ukuran *Docker image* akhir tetap **di bawah 150 MB**.
* **Database:**
  * Lokal (Modul 5): PostgreSQL (`postgres:16-alpine`) dalam kontainer Docker dengan *named volume*.
  * Cloud (Modul 7–8): Amazon RDS PostgreSQL (Multi-AZ).
* **Object Storage (Cloud-Ready untuk Modul 6–7):** Amazon S3 (menggunakan `@aws-sdk/client-s3` secara opsional/kondisional jika `S3_BUCKET_NAME` diisi). **Dilarang keras** menanamkan `AWS_ACCESS_KEY_ID` atau `AWS_SECRET_ACCESS_KEY` secara *hardcoded* di dalam kode; autentikasi di cloud wajib memanfaatkan IAM Role bawaan instance.

---

### 3. Struktur Direktori Target
```text
hotel-reservation/
├── PRD.md
├── .env
├── .env.example
├── .gitignore
├── docker-compose.yml
├── backend/
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       └── index.js
└── frontend/
    ├── index.html
    └── nginx.conf