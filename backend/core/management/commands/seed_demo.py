"""Creates a workspace of sample data. It is marked as a demo, and the app labels it that way."""

import random
import struct
import zlib
from datetime import timedelta

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from automations.models import Automation
from core.models import Activity, Notification, User, Workspace, default_settings
from crm.models import Contact, Conversation, MediaFile, Message
from whatsapp.models import Campaign, Template

FIRST = "Amelia Noah Priya Lucas Sofia Omar Hannah Daniel Leila Mateo Grace Arjun Chloe Yusuf Elena Samuel Ines Kofi Maya Tom Zara Felix Nadia Owen Rosa Kenji Freya Imran Clara Tariq".split()
LAST = "Hughes Patel Marino Khan Bennett Okafor Silva Novak Reid Haddad Larsen Iyer Costa Murphy Tanaka Weber Ali Dubois Shah Campbell Moreau Singh Walsh Rossi Mensah".split()
TAGS = ["Retail", "Wholesale", "VIP", "Newsletter", "Trade"]
CITIES = ["London", "Manchester", "Bristol", "Leeds", "Edinburgh", "Cardiff"]
NAMED = [
    ("Amelia Hughes", ["VIP", "Retail"], "opted_in"), ("Omar Haddad", ["Wholesale"], "opted_in"), ("Sofia Marino", ["Retail"], "opted_in"),
    ("Daniel Okafor", ["Trade"], "no_record"), ("Grace Bennett", ["Retail", "Newsletter"], "opted_in"), ("Kenji Tanaka", ["Wholesale", "VIP"], "opted_in"),
    ("Leila Khan", ["Retail"], "no_record"), ("Tom Walsh", ["Newsletter"], "opted_out"),
]
STOP = "Reply STOP to opt out"
TEMPLATES = [
    ("winter_sale_launch", "marketing", "approved", "image", "", "Hi {{1}}, our winter sale is live. Take *{{2}} off* all linen bedding until Sunday.", STOP, [("url", "Shop the sale", "https://example.com/sale")], ["Amelia", "25%"], ""),
    ("order_shipped", "utility", "approved", "text", "Your order is on its way", "Hi {{1}}, order *{{2}}* has shipped and should arrive on {{3}}.", "Casa Linen", [("url", "Track order", "https://example.com/track")], ["Amelia", "CL-20418", "Friday"], ""),
    ("back_in_stock", "marketing", "approved", "image", "", "Good news, {{1}}. The {{2}} you asked about is back in stock.", STOP, [("quick_reply", "Reserve mine", ""), ("quick_reply", "Not now", "")], ["Sofia", "Oat waffle throw"], ""),
    ("delivery_delay", "utility", "approved", "none", "", "Hi {{1}}, order {{2}} is running late. The new delivery date is {{3}}. Sorry for the wait.", "", [], ["Kenji", "CL-20377", "4 January"], ""),
    ("trade_price_list", "marketing", "pending", "document", "", "Hi {{1}}, here is the new trade price list for {{2}}.", STOP, [], ["Omar", "spring"], ""),
    ("free_gift_today", "marketing", "rejected", "text", "FREE GIFT!!!", "You have WON a free gift. Click now.", "", [], [], "Sample reason: the text reads as misleading."),
    ("review_request", "marketing", "paused", "none", "", "Hi {{1}}, how are you finding your {{2}}? A short review helps other customers.", STOP, [], ["Grace", "linen duvet set"], ""),
]
CHATS = [
    [("out", 2880, "Hi Amelia, order *CL-20418* has shipped and should arrive on Friday."), ("in", 2868, "Lovely, thank you!"), ("in", 64, "Hello again. The duvet set arrived but one pillowcase is missing"), ("out", 58, "Sorry about that, Amelia. Could you check the packing slip?"), ("in", 8, "It says two pillowcases, but there was only one in the box")],
    [("in", 190, "Hi, do you have trade pricing for 40+ sets?"), ("out", 176, "We do. Orders over 40 sets get our wholesale tier."), ("in", 26, "Great. Can we get samples of the oat and the slate before we order?")],
    [("in", 320, "Is the waffle throw back in stock?"), ("out", 311, "It is, as of this morning."), ("in", 300, "Perfect, I will order tonight"), ("out", 298, "Great choice. Delivery is 2 to 3 working days.")],
    [("in", 410, "Morning"), ("in", 409, "We are fitting out a 12 room guest house in Leeds"), ("in", 405, "Who should I speak to about a quote?")],
    [("in", 1640, "Can I change my delivery address?"), ("out", 1630, "Yes, as long as it has not shipped. What is the new address?"), ("in", 1500, "All sorted on the website, thanks!")],
    [("in", 4320, "Invoice received, payment goes out Monday"), ("out", 4290, "Thank you, Kenji. I will hold the stock for you.")],
    [("in", 700, "PRICE"), ("out", 700, "Our price list is at example.com/prices. Reply AGENT to talk to a person."), ("in", 690, "Thanks")],
    [("in", 7200, "STOP")],
]
UNREAD = [1, 1, 0, 3, 0, 0, 0, 0]


def stripes_png(colours, width=480, height=320) -> bytes:
    """A small striped picture, so the media library has something to show."""
    band = height // len(colours)
    rows = b"".join(b"\0" + bytes(colours[min(y // band, len(colours) - 1)]) * width for y in range(height))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def flow(kind, action, value, keywords=(), match="exact", condition=None):
    nodes = [{"id": "trigger", "type": "trigger", "position": {"x": 0, "y": 80}, "data": {"kind": kind, "keywords": list(keywords), "match": match}}]
    edges, last, handle = [], "trigger", None
    if condition:
        nodes.append({"id": "condition", "type": "condition", "position": {"x": 320, "y": 80}, "data": {"kind": condition, "value": ""}})
        edges.append({"id": "e1", "source": "trigger", "target": "condition", "sourceHandle": None})
        last, handle = "condition", "yes"
    nodes.append({"id": "action", "type": "action", "position": {"x": 640 if condition else 320, "y": 80}, "data": {"kind": action, "value": value}})
    edges.append({"id": "e2", "source": last, "target": "action", "sourceHandle": handle})
    return {"nodes": nodes, "edges": edges}


class Command(BaseCommand):
    help = "Create a demo workspace with sample data."

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True)
        parser.add_argument("--password", required=True)
        parser.add_argument("--username")

    @transaction.atomic
    def handle(self, *args, email, password, username=None, **options):
        r, now = random.Random(11), timezone.now()
        settings = default_settings()
        settings["profile"] = {"category": "Retail", "email": "hello@example.com", "website": "https://example.com", "about": "Linen bedding, towels and throws."}
        ws = Workspace.objects.create(name="Casa Linen", is_demo=True, settings=settings)
        owner = User.objects.create_user(email, password, username=username.lower() if username else None, name="SkyERP", workspace=ws, role="Super Admin", team="Management")
        staff = {}
        for name, role, team, active in [("Ben Archer", "Campaign Manager", "Marketing", True), ("Rina Desai", "Admin", "Trade sales", True), ("Jonas Berg", "Support Agent", "Support", True), ("Alice Moreau", "Viewer", "Management", False)]:
            # Demo colleagues have no password, so nobody can sign in as them.
            mail = f"{name.split()[0].lower()}@example.com"
            if User.objects.filter(email=mail).exists():
                mail = mail.replace("@", f".{str(ws.pk)[:8]}@")
            staff[name] = User.objects.create_user(mail, None, name=name, workspace=ws, role=role, team=team, is_active=active)

        contacts = []
        for i in range(640):
            name, tags, opt_in = NAMED[i] if i < len(NAMED) else (f"{r.choice(FIRST)} {r.choice(LAST)}", r.sample(TAGS, r.choice([1, 1, 2])), r.choices(["opted_in", "no_record", "opted_out"], [74, 21, 5])[0])
            contacts.append(Contact(
                # +44 7700 900000 to 900999 is reserved for fiction, so nobody real can be messaged.
                workspace=ws, name=name, phone=f"+447700900{i:03d}", tags=tags, opt_in=opt_in, custom_fields={"City": r.choice(CITIES)},
                email=f"{name.lower().replace(' ', '.')}{i or ''}@example.com" if r.random() > 0.3 else "",
            ))
        Contact.objects.bulk_create(contacts)
        for i, c in enumerate(contacts):
            c.created_at = now - timedelta(days=60 + i * 9 if i < 8 else int(r.random() ** 1.4 * 200), minutes=r.randint(1, 600))
        Contact.objects.bulk_update(contacts, ["created_at"], batch_size=500)
        conversations = [Conversation(workspace=ws, contact=c) for c in contacts]
        Conversation.objects.bulk_create(conversations)

        for name, colours in [("Winter sale banner.png", [(219, 227, 234), (184, 199, 212), (244, 241, 234)]), ("Oat waffle throw.png", [(239, 231, 218), (227, 213, 188), (217, 199, 168)]), ("Towel colours.png", [(95, 114, 133), (233, 220, 195), (201, 143, 107), (125, 151, 139)])]:
            data = stripes_png(colours)
            m = MediaFile(workspace=ws, name=name, kind="image", mime="image/png", size=len(data))
            m.file.save(name, ContentFile(data))
        image = MediaFile.objects.filter(workspace=ws).order_by("created_at").first()

        t = {}
        for i, (name, cat, status, header, head_text, body, footer, buttons, examples, reason) in enumerate(TEMPLATES):
            t[name] = Template.objects.create(
                workspace=ws, name=name, category=cat, language="en_GB", status=status, header_type=header, header_text=head_text, body=body, footer=footer,
                buttons=[{"type": a, "text": b, "value": c} for a, b, c in buttons], examples=examples, rejection_reason=reason, source="sample", header_media=image if header == "image" else None,
            )
            Template.objects.filter(pk=t[name].pk).update(updated_at=now - timedelta(days=3 + i * 6))

        messages, stamps = [], []

        def add(conversation, direction, at, text, **extra):
            messages.append(Message(workspace=ws, conversation=conversation, direction=direction, text=text, type=extra.pop("type", "text"), **extra))
            stamps.append(at)

        def outcome(delivery, read):
            x = r.random()
            return "failed" if x > delivery else "read" if r.random() < read else "delivered"

        reach = [v for v in conversations if v.contact.opt_in == "opted_in"]
        order = t["order_shipped"]
        for day in range(89, -1, -1):
            for _ in range(int(r.randint(14, 30) * (1.5 - day / 180) * (0.6 if (now - timedelta(days=day)).weekday() > 4 else 1))):
                v = r.choice(conversations[8:])
                values = [v.contact.name.split()[0], f"CL-{r.randint(20000, 20999)}", "Friday"]
                add(v, "out", now - timedelta(days=day, minutes=r.randint(60, 700)), order.render(values), type="template", status=outcome(0.98, 0.86), template={"template_id": str(order.pk), "values": values})

        def campaign(name, template, audience, status, *, days=0, count=0, sent=None, delivery=0.97, read=0.75, future=0):
            tpl = t[template]
            pool = reach if audience["type"] == "all" else [v for v in reach if set(v.contact.tags) & set(audience["tags"])]
            when = (now + timedelta(days=future)).replace(minute=0, second=0, microsecond=0) if future else now - timedelta(days=days, hours=2)
            c = Campaign.objects.create(
                workspace=ws, name=name, template=tpl, media=image if tpl.header_type == "image" else None, audience=audience, status=status, scheduled_at=when, timezone="Europe/London",
                variables=[{"source": "first_name", "value": ""}, *({"source": "text", "value": e} for e in tpl.examples[1:])], recipient_count=len(pool), created_by=owner,
                started_at=None if future else when, finished_at=when if status == "completed" else None,
            )
            Campaign.objects.filter(pk=c.pk).update(created_at=when - timedelta(days=2 + future))
            for v in pool[: sent if sent is not None else (0 if future else len(pool))]:
                values = [v.contact.name.split()[0], *tpl.examples[1:]]
                add(v, "out", when + timedelta(minutes=r.randint(0, 40)), tpl.render(values), type="template", campaign=c, status=outcome(delivery, read), template={"template_id": str(tpl.pk), "values": values})

        everyone = {"type": "all"}
        campaign("Autumn clearance", "winter_sale_launch", everyone, "completed", days=45, delivery=0.948, read=0.66)
        campaign("VIP early access", "winter_sale_launch", {"type": "tags", "tags": ["VIP"]}, "completed", days=27, delivery=0.986, read=0.91)
        campaign("Trade open day", "back_in_stock", {"type": "tags", "tags": ["Trade"]}, "completed", days=19, delivery=0.957, read=0.69)
        campaign("Waffle throw restock", "back_in_stock", {"type": "tags", "tags": ["Retail"]}, "completed", days=11, delivery=0.981, read=0.84)
        campaign("Winter sale launch", "winter_sale_launch", everyone, "completed", days=4, delivery=0.972, read=0.78)
        campaign("Trade restock notice", "back_in_stock", {"type": "tags", "tags": ["Wholesale"]}, "paused", days=1, sent=47, read=0.71)
        campaign("New year refresh", "winter_sale_launch", everyone, "scheduled", future=8)

        for v, chat in zip(conversations, CHATS, strict=False):
            for direction, ago, text in chat:
                add(v, direction, now - timedelta(minutes=ago), text, **({"status": "read", "sent_by": staff["Jonas Berg"]} if direction == "out" else {}))
        Message.objects.bulk_create(messages, batch_size=1000)
        latest, inbound = {}, {}
        for m, at in zip(messages, stamps, strict=True):
            m.created_at = m.status_at = at
            if at > latest.get(m.conversation_id, (now - timedelta(days=9999), ""))[0]:
                latest[m.conversation_id] = (at, ("You: " if m.direction == "out" else "") + m.text)
            if m.direction == "in":
                inbound[m.conversation_id] = max(at, inbound.get(m.conversation_id, at))
        Message.objects.bulk_update(messages, ["created_at", "status_at"], batch_size=1000)
        for i, v in enumerate(conversations):
            at, text = latest.get(v.pk, (None, ""))
            v.last_message_at, v.preview, v.last_inbound_at = at, text[:160], inbound.get(v.pk)
            v.contact.last_message_at = at
            if i < 8:
                v.unread, v.assigned_to = UNREAD[i], [staff["Jonas Berg"], staff["Rina Desai"], staff["Jonas Berg"], None, staff["Jonas Berg"], staff["Rina Desai"], None, None][i]
        Conversation.objects.bulk_update(conversations, ["last_message_at", "preview", "last_inbound_at", "unread", "assigned_to"], batch_size=500)
        Contact.objects.bulk_update(contacts, ["last_message_at"], batch_size=500)

        for name, active, spec in [
            ("Welcome new customers", True, flow("welcome", "reply", "Hi, thanks for messaging Casa Linen. How can we help?")),
            ("Price list", True, flow("keyword", "reply", "Our price list is at example.com/prices. Reply AGENT to talk to a person.", ["PRICE", "PRICES"])),
            ("Out of office", True, flow("business_hours", "reply", "We are closed right now and will reply when we open.", condition="out_of_hours")),
            ("Delivery times", True, flow("faq", "reply", "UK delivery takes 2 to 3 working days.", ["delivery", "shipping", "arrive"], "contains")),
            ("Trade enquiries", False, flow("keyword", "assign", str(staff["Rina Desai"].pk), ["trade", "wholesale"], "contains")),
        ]:
            Automation.objects.create(workspace=ws, name=name, active=active, **spec)
        for hours, kind, title, href in [(96, "campaign", "Winter sale launch completed", "/campaigns"), (30, "template", "back_in_stock approved", "/templates"), (6, "contact", "38 contacts imported", "/contacts")]:
            a = Activity.objects.create(workspace=ws, type=kind, title=title, href=href)
            Activity.objects.filter(pk=a.pk).update(created_at=now - timedelta(hours=hours))
        Notification.objects.create(workspace=ws, user=owner, title="Daniel Okafor is waiting for a reply", href="/inbox")
        self.stdout.write(f"Demo workspace ready for {email}")
