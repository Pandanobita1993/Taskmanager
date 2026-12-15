# Hệ thống Sao lưu & Tái nạp Dữ liệu TaskFlow (Định kỳ 3 tháng / Bấm thủ công)

Tài liệu này hướng dẫn Quản trị viên thiết lập một máy Windows cố định để sao lưu toàn bộ dữ liệu Supabase (gói Free) ở **cả định dạng đóng lẫn định dạng mở**, cũng như cách **tái nạp lên tài khoản Supabase mới hoặc hệ cơ sở dữ liệu khác** khi cần.

---

## 1. Hai cách vận hành song song

| Cách sao lưu | Dành cho ai | Lấy được gì | Cách kích hoạt |
|---|---|---|---|
| **A. Ngay trên Web (`Quản trị -> Sao lưu dữ liệu`)** | Tài khoản Quản trị (`sys_admin` / `hr_admin`) | Toàn bộ dữ liệu 35 bảng (`open/csv`, `open/json`, `open/schema.json` + `closed/data-upsert.sql`, `closed/snapshot.taskflow.json`) + toàn bộ ảnh bằng chứng `storage/task-proofs` + `manifest.json` | Quản trị viên chọn thư mục trên máy rồi bấm **"Sao lưu toàn bộ ngay"** (có nhắc hạn tự động mỗi **90 ngày / 3 tháng**) |
| **B. Bộ Script Windows (`scripts/backup/backup.ps1`)** | Máy Windows cố định của Quản trị viên | Mọi thứ ở trên **CỘNG THÊM** cấu trúc gốc `pg_dump` (`schema.sql`, hàm RPC, RLS policies, `public.dump`, bảng `auth.users` kèm mã băm mật khẩu, `pg_cron`) và nén mã hóa **AES-256 (`.7z`)** | Chạy tự động ngầm **3 tháng/lần** qua Windows Task Scheduler (`schedule-task.ps1`) hoặc bấm chạy tay bất kỳ lúc nào |

---

## 2. Cấu trúc mỗi bản sao lưu (Định dạng Đóng + Mở)

Mỗi lần sao lưu sẽ sinh ra một thư mục `TaskFlow_YYYY-MM-DD_HHmm` (hoặc file nén mã hóa `.7z`):

```text
TaskFlow_2026-12-15_1630/
├── manifest.json                 # Tổng số bảng, số dòng từng bảng & mã băm SHA-256 kiểm tra toàn vẹn
├── closed/                       # ĐỊNH DẠNG ĐÓNG (tái nạp lên Supabase mới hoặc PostgreSQL)
│   ├── schema.sql                # Toàn bộ bảng, index, hàm RPC, trigger, RLS policies (từ backup.ps1)
│   ├── data.sql / data-upsert.sql# Toàn bộ dữ liệu chuẩn PostgreSQL (tắt trigger khi nạp)
│   ├── public.dump               # Bản nhị phân pg_restore
│   ├── auth-data.sql             # Tài khoản & mật khẩu băm nhân viên (auth.users + identities)
│   ├── auth-triggers.sql         # Trigger gắn trên auth.users
│   ├── storage-buckets.json      # Cấu hình bucket Storage
│   └── cron-jobs.sql             # Lịch tự động pg_cron
├── open/                         # ĐỊNH DẠNG MỞ (tái nạp sang MySQL, SQL Server, SQLite, hoặc mở Excel)
│   ├── schema.json               # Mô tả tên bảng, cột, kiểu dữ liệu trung lập, khóa chính & thứ tự phụ thuộc
│   ├── csv/*.csv                 # 1 bảng = 1 file CSV chuẩn UTF-8
│   └── json/*.json               # 1 bảng = 1 file JSON giữ nguyên mảng & JSONB (từ bản sao lưu Web)
└── storage/
    └── task-proofs/...           # Toàn bộ file ảnh bằng chứng giữ nguyên đường dẫn gốc
```

---

## 3. Thiết lập máy Windows sao lưu tự động 3 tháng/lần (Chỉ làm 1 lần)

1. **Cài công cụ chuẩn trên máy Quản trị** (mở PowerShell chạy 2 lệnh):
   ```powershell
   winget install PostgreSQL.PostgreSQL.17
   winget install 7zip.7zip
   ```
   *(Lưu ý: Supabase yêu cầu PostgreSQL client bản 16 hoặc 17 trở lên).*

2. **Tạo file cấu hình riêng trên máy Quản trị**:
   - Copy file `scripts\backup\.env.backup.example` thành `scripts\backup\.env.backup`.
   - Điền các thông số lấy từ Supabase Dashboard:
     - `SUPABASE_DB_URL`: bấm nút **Connect** (góc trên Supabase) -> mục **Session pooler** (cổng `5432`, hỗ trợ mạng IPv4 Việt Nam).
     - `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`: vào **Project Settings -> API**.
     - `BACKUP_DIR="D:\TaskFlow-Backups"` (thư mục trên ổ cứng máy quản trị).
     - `BACKUP_INTERVAL_DAYS=90` (chu kỳ 3 tháng = 90 ngày).
     - `BACKUP_ZIP_PASSWORD`: đặt mật khẩu mã hóa file `.7z`.

3. **Đăng ký hẹn giờ tự động & chạy thử bản đầu tiên**:
   ```powershell
   cd "H:\My Drive\task-manager-app\scripts\backup"
   powershell -ExecutionPolicy Bypass -File .\schedule-task.ps1 -RunNow
   ```
   - Từ đó về sau, Windows tự kiểm tra mỗi ngày và tự động sao lưu đúng chu kỳ **90 ngày (3 tháng/lần)**. Kể cả đúng giờ hẹn mà máy đang tắt, ngay khi bật máy lên Windows sẽ tự chạy bù (`StartWhenAvailable`).
   - Khi muốn bấm sao lưu thủ công bất kỳ lúc nào (không chờ đủ 3 tháng):
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\backup.ps1
     ```

---

## 4. Cách tái nạp (Khôi phục) khi cần chuyển nhà

### Trường hợp A: Nạp lên một tài khoản / project Supabase mới
- **Cách 1 (Đầy đủ 100% qua PowerShell — giữ nguyên cả mật khẩu đăng nhập nhân viên & hàm RPC):**
  1. Tạo project mới trên tài khoản Supabase mới, lấy chuỗi kết nối Session Pooler (`TargetDbUrl`), `Project URL` và `service_role key` mới.
  2. Chạy lệnh:
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\restore.ps1 `
       -BackupPath "D:\TaskFlow-Backups\TaskFlow_2026-12-15_1630.7z" `
       -Target supabase `
       -TargetDbUrl "postgresql://postgres.NEW_REF:NEW_PASS@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres" `
       -TargetSupabaseUrl "https://NEW_REF.supabase.co" `
       -TargetServiceRoleKey "eyJ..."
     ```
  3. Script sẽ tự tạo lại bucket, nạp tài khoản đăng nhập, dựng lại toàn bộ bảng/RPC/RLS, đổ dữ liệu, tải toàn bộ ảnh bằng chứng lên Storage mới và **đối chiếu số dòng từng bảng với `manifest.json`**.
  4. Cập nhật `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` trên `.env` / Vercel sang project mới là xong!

- **Cách 2 (Ngay trên giao diện Web `Quản trị -> Sao lưu dữ liệu`):**
  1. Trên project Supabase mới, chạy các file `.sql` migration trong thư mục gốc của repo để dựng bảng & RPC.
  2. Mở mục **Quản trị -> Sao lưu dữ liệu -> Khôi phục / Tái nạp lên Supabase đích**, chọn thư mục `TaskFlow_Backup_*` trên máy, điền `Supabase URL` + `Service Role Key` của project đích và bấm **Bắt đầu tái nạp**.

### Trường hợp B: Nạp sang PostgreSQL thuần (Tự host / RDS / Cloud SQL, không dùng Supabase)
```powershell
powershell -ExecutionPolicy Bypass -File .\restore.ps1 `
  -BackupPath "D:\TaskFlow-Backups\TaskFlow_2026-12-15_1630.7z" `
  -Target postgres `
  -TargetDbUrl "postgresql://postgres:PASS@ your-postgres-host:5432/taskflow"
```
Script tự động lọc bỏ các câu lệnh RLS/role riêng của Supabase (`auth.uid()`, `anon`, `authenticated`), ghi nhật ký các dòng đã lọc vào `postgres-stripped-clauses.log`, dựng toàn bộ bảng + hàm PL/pgSQL + dữ liệu và kiểm tra khớp số dòng.

### Trường hợp C: Nạp sang hệ Cơ sở dữ liệu khác (MySQL, SQL Server, SQLite, Oracle...)
1. Giải nén bản sao lưu, mở thư mục **`open/`**.
2. Đọc **`open/schema.json`**: chứa danh sách toàn bộ bảng theo đúng **thứ tự nạp khóa ngoại** (`restoreOrder`), tên cột, kiểu dữ liệu chuẩn hóa và khóa chính để tạo bảng ở hệ đích.
3. Dùng công cụ import sẵn có của hệ đích (DBeaver, MySQL Workbench, SQL Server Import Wizard, `sqlite3 .import --csv`) nạp lần lượt các file **`open/csv/<tên_bảng>.csv`** hoặc **`open/json/<tên_bảng>.json`**.
4. Ảnh bằng chứng nằm nguyên vẹn trong **`storage/task-proofs/`**, khớp 1-1 với cột `proof_file` trong bảng `tasks` và `bhxh_payments`.
