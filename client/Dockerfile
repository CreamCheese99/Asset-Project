# ---------- build ----------
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# เรียก API ผ่าน path เดียวกับหน้าเว็บ (nginx reverse proxy ส่ง /api ต่อให้ server)
ARG VITE_API_BASE_URL=/api
ARG VITE_APP_MODE=production
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_APP_MODE=$VITE_APP_MODE
RUN npm run build

# ---------- serve ----------
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
