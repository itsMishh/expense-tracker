# Build stage — compile TypeScript to dist/
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Serve stage — static files over nginx
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html/dist
COPY index.html accounts.html analytics.html bills.html budget.html earnings.html expenses.html login.html signup.html /usr/share/nginx/html/
COPY styles /usr/share/nginx/html/styles
COPY vendor /usr/share/nginx/html/vendor
COPY assets /usr/share/nginx/html/assets
EXPOSE 80
