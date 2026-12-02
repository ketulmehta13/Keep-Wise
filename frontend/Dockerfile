# KeepWise web app — static build served by nginx, which also proxies /api and /socket.io
# to the API container (same origin, so auth cookies just work).
#   docker build -t keepwise-web ./frontend

FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_PRIVACY_CONTACT=
ENV VITE_PRIVACY_CONTACT=$VITE_PRIVACY_CONTACT
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
