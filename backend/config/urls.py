from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.permissions import AllowAny
from rest_framework.routers import SimpleRouter

from automations.views import AutomationViewSet
from billing.views import BillingView, VerifyPaymentView, razorpay_webhook
from core import views as core
from crm import views as crm
from whatsapp import views as wa

router = SimpleRouter(trailing_slash=False)
for prefix, view in {
    "team": core.TeamViewSet,
    "api-keys": core.ApiKeyViewSet,
    "activity": core.ActivityViewSet,
    "notifications": core.NotificationViewSet,
    "contacts": crm.ContactViewSet,
    "groups": crm.GroupViewSet,
    "conversations": crm.ConversationViewSet,
    "media": crm.MediaViewSet,
    "accounts": wa.AccountViewSet,
    "templates": wa.TemplateViewSet,
    "campaigns": wa.CampaignViewSet,
    "webhook-logs": wa.WebhookLogViewSet,
    "api-logs": wa.ApiLogViewSet,
    "automations": AutomationViewSet,
}.items():
    router.register(prefix, view, basename=prefix)

v1 = [
    path("auth/session", core.SessionView.as_view()),
    path("auth/login", core.LoginView.as_view()),
    path("auth/logout", core.LogoutView.as_view()),
    path("auth/register", core.RegisterView.as_view()),
    path("auth/forgot-password", core.ForgotPasswordView.as_view()),
    path("auth/set-password", core.SetPasswordView.as_view()),
    path("settings", core.SettingsView.as_view()),
    path("permissions", core.PermissionsView.as_view()),
    path("overview", wa.OverviewView.as_view()),
    path("analytics", wa.AnalyticsView.as_view()),
    path("billing", BillingView.as_view()),
    path("billing/verify", VerifyPaymentView.as_view()),
    path("external/messages", wa.ExternalMessagesView.as_view()),
    path("external/messages/<uuid:pk>", wa.ExternalMessageStatusView.as_view()),
    path("external/contacts", wa.ExternalContactsView.as_view()),
    *router.urls,
]
public = {"authentication_classes": [], "permission_classes": [AllowAny]}
urlpatterns = [
    path("api/v1/", include(v1)),
    path("api/webhooks/whatsapp", wa.meta_webhook),
    path("api/webhooks/razorpay", razorpay_webhook),
    path("api/schema", SpectacularAPIView.as_view(**public), name="schema"),
    path("api/docs", SpectacularSwaggerView.as_view(**public)),
    path("api/health", core.health),
    path("metrics", core.metrics),
]
