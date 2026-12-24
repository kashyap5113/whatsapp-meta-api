from cryptography.fernet import Fernet
from django.conf import settings


def encrypt(value: str) -> str:
    return Fernet(settings.FIELD_ENCRYPTION_KEY).encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    return Fernet(settings.FIELD_ENCRYPTION_KEY).decrypt(value.encode()).decode()
