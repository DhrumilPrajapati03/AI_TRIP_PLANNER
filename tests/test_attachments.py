import asyncio
import json
from unittest import TestCase
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.attachments import MAX_PDF, MAX_READS, Attachments, check_link, clean, pdf_text
from backend.settings import Settings
from main import authenticated_store, create_app

JPEG = b"\xff\xd8\xff" + b"0" * 50
FOUND = {"found": True, "title": "Hotel in Munnar", "details": ["Check-in 14 Jan 2027"]}
KEYS = {"GROQ_API_KEY": "g", "TAVILY_API_KEY": "t"}


def reply(content, status=200):
    return httpx.Response(status, json={"choices": [{"message": {"content": content}}]})



def simple_pdf(text):
    """A minimal one-page PDF that shows the given line of text."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
               b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    return bytes(out)

class ReaderTests(TestCase):
    def run_with(self, handler, job):
        async def run():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                return await job(Attachments(client))
        with patch.dict("os.environ", KEYS):
            return asyncio.run(run())

    def status(self, handler, job):
        with self.assertRaises(HTTPException) as caught:
            self.run_with(handler, job)
        return caught.exception.status_code

    def test_picture_is_read_and_private_details_are_dropped(self):
        answer = {**FOUND, "details": ["Check-in 14 Jan 2027", "Paid with 4111 1111 1111 1111", "Mail asha@example.com", "- <b>2 adults</b>"]}
        result = self.run_with(lambda request: reply(json.dumps(answer)), lambda a: a.file(JPEG, "receipt"))
        self.assertEqual(result, {"title": "Hotel in Munnar", "details": ["Check-in 14 Jan 2027", "Paid with", "Mail", "b2 adults/b"]})

    def test_unknown_types_and_big_pictures_are_refused_without_a_call(self):
        fail = lambda request: self.fail("no request expected")  # noqa: E731
        self.assertEqual(self.status(fail, lambda a: a.file(b"MZ program", "file")), 415)
        self.assertEqual(self.status(fail, lambda a: a.file(JPEG + b"0" * 3_000_000, "file")), 413)

    def test_failures_are_explained(self):
        job = lambda a: a.file(JPEG, "file")  # noqa: E731
        self.assertEqual(self.status(lambda r: reply('{"found": false}'), job), 422)
        self.assertEqual(self.status(lambda r: reply("", 429), job), 429)
        self.assertEqual(self.status(lambda r: reply("", 500), job), 502)
        self.assertEqual(self.status(lambda r: reply("{broken}"), job), 502)

    def test_text_is_read_from_a_real_pdf(self):
        self.assertIn("Check-in 14 Jan 2027", asyncio.run(pdf_text(simple_pdf("Check-in 14 Jan 2027"))))

    def test_damaged_pdf(self):
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(pdf_text(b"%PDF-1.7 nonsense"))
        self.assertEqual(caught.exception.status_code, 422)

    def test_link_is_fetched_by_the_search_service_only(self):
        hosts = []

        def handler(request):
            hosts.append(request.url.host)
            return reply(json.dumps(FOUND)) if "groq" in request.url.host else httpx.Response(200, json={"results": [{"raw_content": "Munnar " * 20}]})
        self.assertEqual(self.run_with(handler, lambda a: a.link("example.com/munnar")), {"title": FOUND["title"], "details": FOUND["details"]})
        self.assertEqual(hosts, ["api.tavily.com", "api.groq.com"])
        self.assertEqual(self.status(lambda r: httpx.Response(200, json={"results": []}), lambda a: a.link("https://example.com")), 422)

    def test_private_addresses_are_refused(self):
        for url in ("http://127.0.0.1/x", "http://[::1]/", "http://localhost:8000", "file:///etc/passwd", "https://u:p@example.com",
                    "http://db.internal", "http://2130706433", "http://0x7f.1", "javascript:alert(1)", "https://example.com:bad"):
            with self.assertRaises(HTTPException, msg=url):
                check_link(url)
        self.assertEqual(check_link("www.youtube.com/watch?v=1"), "https://www.youtube.com/watch?v=1")

    def test_output_is_bounded(self):
        result = clean(json.dumps({"found": True, "title": "t" * 200, "details": ["word " * 100] * 50}))
        self.assertLessEqual(len(result["title"]), 60)
        self.assertLessEqual(sum(map(len, result["details"])), 1100)


class AttachmentApiTests(TestCase):
    def setUp(self):
        self.app = create_app(Settings("postgresql://t:t@127.0.0.1/t?sslmode=require", "https://t.example/auth", "k" * 36, ("https://trip.example.com",)))
        self.client = TestClient(self.app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

    def sign_in(self):
        self.app.dependency_overrides[authenticated_store] = lambda: AsyncMock(user_id="u1")
        self.app.state.attachments.file = AsyncMock(return_value=FOUND)
        self.app.state.attachments.link = AsyncMock(return_value=FOUND)

    def test_sign_in_is_required(self):
        self.assertEqual(self.client.post("/attachments/file", content=JPEG).status_code, 401)
        self.assertEqual(self.client.post("/attachments/link", json={"url": "https://example.com"}).status_code, 401)

    def test_uploads_above_the_message_limit_work_up_to_their_own(self):
        self.sign_in()
        self.assertEqual(self.client.post("/attachments/file?kind=receipt", content=JPEG + b"0" * 100_000).status_code, 200)
        self.assertEqual(self.app.state.attachments.file.await_args.args[1], "receipt")
        self.assertEqual(self.client.post("/attachments/file", content=b"0" * (MAX_PDF + 1)).status_code, 413)
        self.assertEqual(self.client.post("/attachments/file", content=b"").status_code, 422)
        self.assertEqual(self.client.post("/attachments/file?kind=other", content=JPEG).status_code, 422)

    def test_each_user_has_a_limit(self):
        self.sign_in()
        codes = [self.client.post("/attachments/link", json={"url": "https://example.com"}).status_code for _ in range(MAX_READS + 1)]
        self.assertEqual(codes, [200] * MAX_READS + [429])
