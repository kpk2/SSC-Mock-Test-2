FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
ENV PORT=3000
ENV BOOK_REQUESTS_FILE=/var/data/book-requests.json
ENV MOCK_TESTS_FILE=/var/data/mock-tests.json
ENV MOCK_UPLOADS_DIR=/var/data/mock-uploads
ENV MOCK_FILE_MAX_MB=5

RUN mkdir -p /var/data

EXPOSE 3000

CMD ["npm", "start"]
