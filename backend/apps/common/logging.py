import json
import logging


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        request = getattr(record, "request", None)
        if request is not None and hasattr(request, "method"):
            entry["method"], entry["path"] = request.method, request.path  # so'rov matni yozilmaydi
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False)


class ErrorCounter(logging.Handler):
    """500 xatolari va yiqilgan vazifalar monitoringda ko'rinadi."""

    def emit(self, record: logging.LogRecord) -> None:
        from .monitoring import count_error

        count_error()
