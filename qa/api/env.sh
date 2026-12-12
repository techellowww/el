export DATABASE_URL="$(node -e 'const u=new URL(require("fs").readFileSync("D:/el/frontend/.env","utf8").match(/^DATABASE_URL="?([^"\r\n]+)/m)[1]);u.pathname="/el_app_qa";console.log(u.href)')"
export SMTP_HOST=127.0.0.1 SMTP_PORT=1 SMTP_USER=none SMTP_PASS=none SMTP_FROM=none@clienthub.local
export NEXT_PUBLIC_CHAT_SERVER_URL=http://localhost:5101 NEXT_PUBLIC_APP_URL=http://localhost:3100 CLIENT_URL=http://localhost:3100
