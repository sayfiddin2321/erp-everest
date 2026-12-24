from io import BytesIO

from django.core.files.base import ContentFile
from django.db import migrations
from PIL import Image


def make_thumbnails(apps, schema_editor):
    """Avval yuklangan rasmlarga kichik nusxa. Fayli yo'q rasm asl holida qoladi."""
    for row in apps.get_model("catalog", "ProductImage").objects.filter(thumbnail=""):
        if not row.file.storage.exists(row.file.name):
            continue
        with row.file.open() as source:
            image = Image.open(source)
            image.load()
        image.thumbnail((640, 640))
        buffer = BytesIO()
        image.save(buffer, "WEBP", quality=85)
        row.thumbnail.save("small.webp", ContentFile(buffer.getvalue()), save=True)


class Migration(migrations.Migration):
    dependencies = [("catalog", "0003_pricehistory_is_online_product_is_online_and_more")]

    operations = [migrations.RunPython(make_thumbnails, migrations.RunPython.noop)]
