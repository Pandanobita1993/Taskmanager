# Bảng Thiết Kế Trang Phục Công Sở — 18 Linh Vật TaskFlow

> **Quy tắc thiết kế thống nhất (Art Bible):**
> - **Phong cách:** Chibi kawaii nét viền nâu đậm (`#4A2C1D`), tô cel-shading mềm, nền trong suốt `256x256 WebP` (đủ cặp `_open.webp` + `_closed.webp` khớp từng pixel).
> - **Đỉnh đầu thoáng:** Không vẽ nón/kính/nơ to ở chính giữa đỉnh đầu để người dùng vẫn đeo vừa nón tai bèo, vương miện, kính râm, kính cận.
> - **Giày dép đầy đủ:** 100% bản Nam mang giày tây/loafer/oxford; 100% bản Nữ mang giày cao gót/kitten heels/slingback công sở thanh lịch (không đi chân đất, không mang tất trắng nữ sinh).
> - **Đổi giới tính = Đổi thẳng sprite:** `default` (`<id>_open/closed.webp`) cho **👔 Nam**, `feminine` (`<id>_feminine_open/closed.webp`) cho **🌸 Nữ**.

---

## Bảng Tổng Hợp Trang Phục 18 Linh Vật

| # | Loài (`id`) | 👔 Phiên bản Nam (`default`) | 🌸 Phiên bản Nữ (`feminine`) | Trạng thái |
| :-: | :--- | :--- | :--- | :---: |
| 1 | **🐯 Dần · Hổ** (`tiger`) | Sơ mi trắng, cà vạt sọc navy, gile xám-navy, quần âu & giày tây đen | Dáng chibi thon gọn trẻ trung: sơ mi lụa trắng cổ V + blazer croptop be sáng xắn tay + chân váy ngắn xanh pastel khói đai khóa vàng + giày cao gót màu kem nude + khuyên ngọc trai | ✅ **Hoàn thành** |
| 2 | **🍊 Capybara** (`capybara`) | Sơ mi trắng + gile be kem, cà vạt nâu sữa, quần tây nâu & giày loafer bóng | Đầm công sở kem cổ V có đai khóa vàng, blazer lửng màu caramel khoác hờ, khuyên & dây chuyền ngọc trai, giày cao gót nude | ✅ **Hoàn thành** |
| 3 | **🐱 Mão · Mèo** (`cat`) | Sơ mi xanh pastel + gile xám ghi 2 khuy, cà vạt navy mảnh, quần âu & giày oxford đen | Áo lụa cổ nơ rủ màu trắng ngà + dây chuyền vàng + chân váy bút chì cạp cao xanh navy đai khóa vàng, khuyên ngọc trai, giày cao gót đen mũi nhọn | ✅ **Hoàn thành** |
| 4 | **🐶 Tuất · Chó** (`dog`) | Sơ mi trắng xắn tay + cà vạt xanh dương + quần tây kaki công sở có thắt lưng, giày tây nâu | Áo blouse trắng tay bồng nhẹ + chân váy chữ A công sở màu be/camel thắt đai vàng, giày kitten-heel màu nude | ⏳ Kế tiếp |
| 5 | **🐭 Tý · Chuột** (`rat`) | Áo sơ mi kẻ sọc mảnh xanh trắng + gile len xám than, quần tây gọn, giày oxford | Sơ mi lụa hồng phấn + chân váy bút chì xám ghi cạp cao, khuyên tai bạc nhỏ, giày cao gót đen | ⏳ Chờ vẽ |
| 6 | **🐃 Sửu · Trâu** (`buffalo`) | Vest công sở xanh navy đậm 2 khuy chỉnh tề, sơ mi trắng, cà vạt đỏ đô, giày tây đen bóng | Blazer lửng xanh navy + áo lụa trắng cổ V + chân váy bút chì navy thắt đai khóa vàng, khuyên & dây chuyền ngọc trai, giày cao gót đỏ đen | ✅ **Hoàn thành** |
| 7 | **🐲 Thìn · Rồng** (`dragon`) | Bộ suit công sở đen-xám kiểu giám đốc, sơ mi trắng, cà vạt vàng đồng, giày tây đen | Đầm công sở ôm sát màu xanh cổ vịt / đen sang trọng, cổ đắp chéo, dây chuyền vàng, giày cao gót đen ánh kim | ⏳ Chờ vẽ |
| 8 | **🐍 Tỵ · Rắn** (`snake`) | Áo cổ lọ đen lịch lãm + blazer màu xanh rêu đậm, quần tây tối màu, giày loafer đen | Đầm body công sở cổ vuông tay lỡ màu xanh ngọc lục bảo, đai eo mảnh, khuyên tai vàng dài, giày cao gót đen | ⏳ Chờ vẽ |
| 9 | **🐴 Ngọ · Ngựa** (`horse`) | Sơ mi trắng cổ đứng + blazer nâu tweed phong độ, cà vạt navy, quần tây kem, giày da nâu | Áo cổ lọ kem + blazer kẻ caro nâu-be + chân váy ngắn công sở nâu socola, boots cổ thấp / cao gót nâu | ⏳ Chờ vẽ |
| 10 | **🐐 Mùi · Dê** (`goat`) | Sơ mi xanh mint nhạt + áo gile len kem, quần tây xám nhạt, giày loafer nâu sáng | Đầm công sở dáng chữ A cổ sen cách điệu màu xanh bơ/kem nhẹ, thắt lưng mảnh, giày slingback kem | ⏳ Chờ vẽ |
| 11 | **🐵 Thân · Khỉ** (`monkey`) | Sơ mi trắng xắn tay + dây đeo quần (suspender) nâu công sở trẻ trung, nơ bướm nhỏ, giày tây nâu | Áo peplum công sở màu đỏ gạch/cam đất + chân váy bút chì đen cạp cao, giày cao gót đen | ⏳ Chờ vẽ |
| 12 | **🐔 Dậu · Gà** (`rooster`) | Sơ mi trắng + cà vạt đỏ tươi + vest ghi sáng chỉn chu, đồng hồ tay nhỏ, giày tây đen | Áo sơ mi lụa kem cổ trụ + chân váy bút chì đỏ đô có cúc vàng, giày cao gót nude | ⏳ Chờ vẽ |
| 13 | **🐷 Hợi · Heo** (`pig`) | Sơ mi hồng pastel nhạt + vest xanh navy thân thiện, cà vạt chấm bi, giày tây nâu | Đầm công sở cổ V màu hồng đất/mauve có đai eo tôn dáng, khuyên ngọc trai, giày cao gót kem | ⏳ Chờ vẽ |
| 14 | **🐼 Gấu trúc** (`panda`) | Sơ mi trắng + áo vest đen tối giản + cà vạt xanh tre, quần tây đen, giày oxford đen | Bộ set tweed công sở trắng-đen sang chảnh (áo khoác lửng + chân váy ngắn tweed), giày cao gót đen | ⏳ Chờ vẽ |
| 15 | **🦊 Cáo nhỏ** (`fox`) | Sơ mi đen + blazer màu ghi xám hiện đại (không cà vạt), quần âu slim, giày loafer đen | Đầm công sở cổ V màu đen quyền lực có thắt lưng khóa vàng + khuyên tai tròn vàng, giày cao gót đỏ đô | ⏳ Chờ vẽ |
| 16 | **🐰 Thỏ ngọc** (`rabbit`) | Sơ mi trắng + gile xanh pastel + cà vạt xanh đậm, quần tây xám, giày tây nâu | Áo lụa trắng tay lỡ + chân váy bút chì hồng phấn pastel thắt nơ eo mảnh, giày cao gót trắng kem | ⏳ Chờ vẽ |
| 17 | **🐧 Cánh cụt** (`penguin`) | Tuxedo/Suit công sở xanh navy đậm cổ điển, sơ mi trắng, cà vạt xanh băng, giày tây đen bóng | Blazer xanh navy + áo lụa trắng cổ V + chân váy bút chì trắng kem cạp cao, giày cao gót navy | ⏳ Chờ vẽ |
| 18 | **🐸 Ếch xanh** (`frog`) | Sơ mi trắng + cà vạt xanh lá đậm + cardigan/gile màu be, quần tây nâu, giày loafer nâu | Đầm công sở màu trắng kem có viền xanh ô-liu thanh lịch, đai eo mảnh, giày kitten-heel be | ⏳ Chờ vẽ |

---

## Thứ Tự Triển Khai Đề Xuất
- **Đợt 1 (Ưu tiên cao):** `tiger` (✅) → `capybara` → `cat` → `dog`
- **Đợt 2 (Con giáp phổ biến):** `dragon` → `rabbit` → `rat` → `pig`
- **Đợt 3 (Con giáp còn lại):** `buffalo` → `snake` → `horse` → `goat` → `monkey` → `rooster`
- **Đợt 4 (Mở rộng):** `panda` → `fox` → `penguin` → `frog`
