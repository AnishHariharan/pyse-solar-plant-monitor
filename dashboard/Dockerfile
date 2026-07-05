# ---- Build stage: compile the Vite/React app ----
FROM node:22-alpine AS build
WORKDIR /app

# Vite inlines these at build time, so they must be supplied as build args.
ARG VITE_REST_BASE_URL=http://localhost:8080
ARG VITE_WS_URL=ws://localhost:8080/live
ENV VITE_REST_BASE_URL=$VITE_REST_BASE_URL
ENV VITE_WS_URL=$VITE_WS_URL

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Runtime stage: serve the static build ----
FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
