FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd --system --uid 10001 app \
    && mkdir -p /app/staticfiles /app/media /app/private_media \
    && chown app /app/staticfiles /app/media /app/private_media
USER app
EXPOSE 8000
# Oqimlar sekin so'rov (eksport, Telegram) qolganlarini to'xtatib qo'ymasligi uchun.
CMD ["gunicorn", "config.wsgi", "--bind", "0.0.0.0:8000", "--workers", "3", "--threads", "4", "--timeout", "120", "--max-requests", "2000", "--max-requests-jitter", "200", "--worker-tmp-dir", "/dev/shm", "--access-logfile", "-"]
