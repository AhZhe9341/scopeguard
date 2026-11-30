from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

import aiosmtplib


@dataclass(frozen=True, slots=True)
class EmailPayload:
    to_email: str
    subject: str
    body_text: str
    body_html: str
    message_id: str | None = None


class EmailSender(Protocol):
    async def send(self, payload: EmailPayload) -> None: ...


class SmtpEmailSender:
    def __init__(
        self,
        *,
        host: str,
        port: int,
        mail_from: str,
        username: str = "",
        password: str = "",
        use_tls: bool = False,
        timeout_seconds: float = 15.0,
    ) -> None:
        self._host = host
        self._port = port
        self._mail_from = mail_from
        self._username = username
        self._password = password
        self._use_tls = use_tls
        self._timeout_seconds = timeout_seconds

    async def send(self, payload: EmailPayload) -> None:
        msg = EmailMessage()
        msg["From"] = self._mail_from
        msg["To"] = payload.to_email
        msg["Subject"] = payload.subject
        if payload.message_id:
            msg["Message-ID"] = payload.message_id
        msg.set_content(payload.body_text)
        msg.add_alternative(payload.body_html, subtype="html")

        await aiosmtplib.send(
            msg,
            hostname=self._host,
            port=self._port,
            username=self._username or None,
            password=self._password or None,
            use_tls=self._use_tls,
            timeout=self._timeout_seconds,
        )


class ConsoleMemoryEmailSender:
    """In-memory email sender for local development and automated tests."""

    def __init__(self) -> None:
        self.sent_messages: list[EmailPayload] = []

    async def send(self, payload: EmailPayload) -> None:
        self.sent_messages.append(payload)
