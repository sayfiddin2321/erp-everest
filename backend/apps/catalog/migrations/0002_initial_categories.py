from django.db import migrations

NAMES = [
    "Ofis stollari",
    "Rahbar stollari",
    "Kompyuter stollari",
    "Ofis kreslolari",
    "Mehmon stullari",
    "Konferensiya stollari",
    "Ofis shkaflari",
    "Hujjat javonlari",
    "Resepshn mebellari",
    "Yumshoq mebellar",
    "Uy mebellari",
    "Boshqa mahsulotlar",
]


def create(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    Category.objects.bulk_create(
        Category(name=name, position=index * 10) for index, name in enumerate(NAMES, start=1)
    )


class Migration(migrations.Migration):
    dependencies = [("catalog", "0001_initial")]
    operations = [migrations.RunPython(create, migrations.RunPython.noop)]
