# Farebell: uçuş fiyat alarmı

Ayrıntılı plan: PROJE_PLANI.md. Göreve başlamadan ilgili bölümü oku.

## Komutlar
- pnpm dev / pnpm build
- pnpm test / pnpm typecheck / pnpm lint
- pnpm test:e2e: tarayıcıda uçtan uca test. `TEST_DATABASE_URL` ister, 3000 ve 5173 portları boş olmalı
- Veritabanı testleri `TEST_DATABASE_URL` ister (yerel PostgreSQL 15+), yoksa atlanır. Commit öncesi atlanmış test kalmasın.
- pnpm db:generate / pnpm db:migrate
- pnpm job:check-prices

## Kurallar
- Günlük iş dev dalında. main = canlı ortam, birleştirmek için kullanıcı onayı gerekir.
- Commit ve push'u yalnızca ana oturum yapar. Sıra: test, typecheck, lint, code-reviewer, commit, push.
- Her commit'ten hemen sonra `git push origin dev`. --force yok.
- Conventional Commits, İngilizce, commit başına tek iş.
- Gizli bilgiler yalnızca .env ve Railway'de.
- Planda olmayan özellik veya paket eklemeden önce sor.
- Uçuş verisi yalnızca Enuygun ve Kiwi MCP sunucularından. Google Flights kazıma yok.
- Ücretli API yok. Bildirim kanalları mail ve telefon bildirimi (Web Push), WhatsApp ve SMS kapsam dışı.
- SMTP kullanma, Resend HTTPS API kullan.

## Durum
- Aktif faz: 7
