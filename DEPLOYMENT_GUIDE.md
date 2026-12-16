# Chipka Do — Complete Deployment Guide
### Site: chipkado.prahladsingh.in

| | |
|---|---|
| **VPS** | 50.6.44.245, user `prahlad` |
| **Folder** | `/var/www/projects/chipka-do` |
| **PM2 name** | `chipka-do` |
| **Port** | 4230 (inside the server only) |
| **Redis** | the one you already run. All keys start with `chipka:` |

It uses no new port and no mail, so this is shorter than the Dabba Mail guide. Do the parts in order.

---

# PART 1 — Try it on your computer

Unzip `chipka-do.zip`, then:

```bash
cd chipka-do
npm install
npm start
```

Open `http://localhost:4230`, click the **error log** example and press **Chipka do**. Stop it with `Ctrl + C`.

---

# PART 2 — Push it to GitHub

Create an empty GitHub repo called `chipka-do`, then:

```bash
git init -b main
git add .
git commit -m "Chipka Do: first version"
git remote add origin https://github.com/PrahladWebDev/chipka-do.git
git push -u origin main
```

In **Actions**, the **test** step should be green. The **deploy** step fails for now, because the VPS isn't ready yet. That's expected.

---

# PART 3 — DNS

In Hostinger, open the DNS page of `prahladsingh.in` and add one record:

| Type | Name | Points to |
|---|---|---|
| A | chipkado | 50.6.44.245 |

CHECK (it can take a few minutes):

```bash
dig +short A chipkado.prahladsingh.in
```

Should print `50.6.44.245`.

---

# PART 4 — Get it onto the VPS

```bash
node -v
sudo ss -ltnp | grep ':4230 '
```

Node must be `v20.19` or higher. The second command should print nothing, which means the port is free.

```bash
cd /var/www/projects
git clone https://github.com/PrahladWebDev/chipka-do.git chipka-do
cd chipka-do
npm ci --omit=dev
cp .env.example .env
chmod 600 .env
nano .env
```

Change only this line, using the same Redis password as Dabba Mail:

```
REDIS_PASSWORD=your-redis-password
```

If your Redis has no password, delete that line.

---

# PART 5 — Start it with PM2

```bash
pm2 start deploy/ecosystem.config.cjs
pm2 save
```

CHECK:

```bash
pm2 logs chipka-do --lines 10 --nostream
curl http://127.0.0.1:4230/api/health
```

The log should say `Chipka Do: http://localhost:4230`, and curl should return `{"ok":true}`.

---

# PART 6 — Nginx and SSL

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/chipkado.prahladsingh.in
sudo ln -s /etc/nginx/sites-available/chipkado.prahladsingh.in /etc/nginx/sites-enabled/
sudo nginx -t
```

Only if that says `test is successful`:

```bash
sudo systemctl reload nginx
sudo certbot --nginx -d chipkado.prahladsingh.in
```

CHECK:

```bash
curl -I https://chipkado.prahladsingh.in
```

Should be `200`. Certbot edits the live Nginx file, so don't copy `deploy/nginx.conf` over it again later.

---

# PART 7 — The real test

1. Open `https://chipkado.prahladsingh.in` on your phone. Click the **error log** example, press **Chipka do**, then **Hide and create link**.
2. Open the link on another device. You should see **Main error** on top, and no password.
3. Make a paste with **Delete after one read** ticked. Send the link to yourself on WhatsApp. The preview must not delete it. Open it once, then open it again: the second time it's gone.
4. Make a paste with a password and open it in a private window.
5. From the VPS:
   ```bash
   echo "DB_PASSWORD=chai-samosa-99" | curl --data-binary @- https://chipkado.prahladsingh.in
   ```
   You should get a link and `Hid 1 secret: 1 password`.

---

# PART 8 — Automatic deploy

In the GitHub repo, open Settings → Secrets and variables → Actions and add the same four secrets as before:

| Secret | Value |
|---|---|
| `VPS_HOST` | `50.6.44.245` |
| `VPS_USER` | `prahlad` |
| `VPS_SSH_KEY` | private key contents (`cat ~/.ssh/prahladsingh_deploy`) |
| `VPS_PORT` | `22` |

Then open the failed first run in **Actions** and press **Re-run failed jobs**. After that, every push to `main` tests and deploys by itself.

---

# PART 9 — Looking after it

Paste sites get misused, so this part matters. Every day for the first two weeks, then weekly:

```bash
cd /var/www/projects/chipka-do
npm run admin -- stats
npm run admin -- reports
```

For each reported id:

```bash
npm run admin -- show <id>      # read it
npm run admin -- delete <id>    # delete it
npm run admin -- block <id>     # delete it and stop its maker for 30 days
npm run admin -- clear-reports  # when you are done
```

You can't read a paste that has a password, but you can still delete it.

Now and then, check `prahladsingh.in` on `https://transparencyreport.google.com/safe-browsing/search`. If Google ever marks it as unsafe, run `pm2 stop chipka-do` first and find the cause after, because a warning would affect your portfolio too.

**Storage:** all pastes together can use 200 MB of Redis memory. When it's full, new pastes are refused and old ones stay. Redis needs about this much free memory, so check with `free -m`. To change the limit, edit `MAX_STORE_MB` in `.env`, then run `pm2 restart chipka-do`.

---

## If something breaks, check in this order

1. **`pm2 logs chipka-do --lines 50`.** A line that starts with `Not starting` or `Cannot` says what is wrong.
2. **`cannot use Redis`:** wrong password in `.env`. `NOAUTH` means it's missing and `WRONGPASS` means it's wrong.
3. **502 Bad Gateway:** the app isn't running. Run `curl http://127.0.0.1:4230/api/health`.
4. **`wrong_site` error when you create a paste:** `PUBLIC_URL` in `.env` isn't exactly `https://chipkado.prahladsingh.in`.
5. **413 for a paste under 512 KB:** the `client_max_body_size` line is missing from the live Nginx file.
6. **`curl` prints an HTML page that says 301:** you forgot `https://` in the command.

## Roll back a bad deploy

On your own computer:

```bash
git revert HEAD
git push
```
