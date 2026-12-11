from app.routes.academic_years import bp as academic_years_bp
from app.routes.dues import bp as dues_bp
from app.routes.health import bp as health_bp
from app.routes.me import bp as me_bp
from app.routes.members import bp as members_bp
from app.routes.reimbursements import bp as reimbursements_bp
from app.routes.volunteer import bp as volunteer_bp

ALL_BLUEPRINTS = (
    health_bp,
    me_bp,
    academic_years_bp,
    members_bp,
    dues_bp,
    reimbursements_bp,
    volunteer_bp,
)
