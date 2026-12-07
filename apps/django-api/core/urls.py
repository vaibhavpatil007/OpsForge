from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import admin_api, auth, catalog, interview, me

router = DefaultRouter()
# Catalog
router.register("domains", catalog.DomainViewSet, basename="domain")
router.register("paths", catalog.PathViewSet, basename="path")
router.register("modules", catalog.ModuleViewSet, basename="module")
router.register("lessons", catalog.LessonViewSet, basename="lesson")
router.register("labs", catalog.LabViewSet, basename="lab")
router.register("commands", catalog.CommandViewSet, basename="command")
# The signed-in learner
router.register("me/progress", me.MyProgressViewSet, basename="my-progress")
router.register("me/achievements", me.MyAchievementsViewSet, basename="my-achievements")
router.register("me/sessions", me.MySessionsViewSet, basename="my-sessions")
router.register("me/interview-attempts", me.MyInterviewAttemptsViewSet, basename="my-interview-attempts")
router.register("me/notes", me.MyNotesViewSet, basename="my-notes")
# Interview preparation
router.register("interview/questions", interview.QuestionViewSet, basename="interview-question")
# Administration
router.register("admin/users", admin_api.AdminUserViewSet, basename="admin-user")
router.register("admin/sessions", admin_api.AdminSessionViewSet, basename="admin-session")
router.register("admin/domains", admin_api.AdminDomainViewSet, basename="admin-domain")
router.register("admin/questions", admin_api.AdminQuestionViewSet, basename="admin-question")
router.register("admin/research/items", admin_api.AdminResearchItemViewSet, basename="admin-research-item")
router.register("admin/research/runs", admin_api.AdminResearchRunViewSet, basename="admin-research-run")

urlpatterns = [
    path("auth/token/", auth.TokenView.as_view(), name="auth-token"),
    path("auth/me/", auth.MeView.as_view(), name="auth-me"),
    path("me/summary/", me.MySummaryView.as_view(), name="my-summary"),
    path("interview/weekly/", interview.WeeklyView.as_view(), name="interview-weekly"),
    path("admin/stats/", admin_api.AdminStatsView.as_view(), name="admin-stats"),
    path("", include(router.urls)),
]
