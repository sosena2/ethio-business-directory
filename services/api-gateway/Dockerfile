FROM nginx:1.27-alpine
ENV CORE_API_UPSTREAM=http://core-api:8000 \
    REPORT_UPSTREAM=http://report-service:8000 \
    FRONTEND_ORIGIN=http://localhost:5173
COPY nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 80