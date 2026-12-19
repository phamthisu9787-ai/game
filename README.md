<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/13a02644-9d0b-4a0a-80a5-359316af76e7

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Lưu trữ dữ liệu (mỗi tài khoản một file)

```
data/
  global.json            # sessions, giftcode, event, tin nhắn, What's New
  users/<username>.json  # MỖI TÀI KHOẢN MỘT FILE (coins, tướng, skin, nhiệm vụ, thống kê...)
  backups/               # snapshot tự động (10 phút/lần, giữ 12 bản)
```

- Đặt `DATA_DIR` để đổi thư mục dữ liệu (mặc định `./data`).
- Nếu còn file `db.json` cũ, server **tự động tách** sang định dạng mới ở lần chạy đầu và đổi tên thành `db.json.migrated`.
- Tách thủ công: `node scripts/split-legacy-db.mjs <thư-mục-data>`.
- Chỉ file của tài khoản có thay đổi mới được ghi lại; file hỏng sẽ được cách ly (`.corrupt-*`) và khôi phục từ backup.
