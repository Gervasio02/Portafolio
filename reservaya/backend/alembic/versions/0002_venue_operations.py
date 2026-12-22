"""operación del recinto: canchas y cuentas activas, reservas por teléfono, cancelaciones y demo aislada

Solo agrega columnas con valores por omisión y una tabla: las reservas,
cuentas y canchas existentes quedan igual.

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "demo_spaces",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_demo_spaces_expires_at", "demo_spaces", ["expires_at"])

    op.add_column("users", sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("users", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("demo_id", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_users_demo", "users", "demo_spaces", ["demo_id"], ["id"])
    op.create_index("ix_users_demo_id", "users", ["demo_id"])

    op.add_column("courts", sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("courts", sa.Column("demo_id", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_courts_demo", "courts", "demo_spaces", ["demo_id"], ["id"])
    op.create_index("ix_courts_demo_id", "courts", ["demo_id"])
    # El nombre pasa a ser único dentro de cada recinto (real o de demostración).
    op.drop_constraint("courts_name_key", "courts", type_="unique")
    op.create_index("uq_courts_venue_name", "courts", [sa.text("coalesce(demo_id, 0)"), "name"], unique=True)

    op.add_column("services", sa.Column("peak_percent", sa.Integer(), nullable=False, server_default="20"))

    op.add_column("bookings", sa.Column("customer_name", sa.String(80), nullable=True))
    op.add_column("bookings", sa.Column("customer_phone", sa.String(30), nullable=True))
    op.add_column("bookings", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("bookings", sa.Column("cancelled_by", sa.String(12), nullable=True))
    op.add_column("bookings", sa.Column("cancel_reason", sa.String(160), nullable=True))
    op.create_index("ix_bookings_starts_at", "bookings", ["starts_at"])


def downgrade() -> None:
    demo_courts = "SELECT id FROM courts WHERE demo_id IS NOT NULL"
    for table in ["bookings", "blocks", "schedules", "services"]:
        op.execute(f"DELETE FROM {table} WHERE court_id IN ({demo_courts})")
    op.execute("DELETE FROM courts WHERE demo_id IS NOT NULL")
    op.execute("DELETE FROM users WHERE demo_id IS NOT NULL")

    op.drop_index("ix_bookings_starts_at", table_name="bookings")
    for column in ["cancel_reason", "cancelled_by", "cancelled_at", "customer_phone", "customer_name"]:
        op.drop_column("bookings", column)
    op.drop_column("services", "peak_percent")

    op.drop_index("uq_courts_venue_name", table_name="courts")
    op.create_unique_constraint("courts_name_key", "courts", ["name"])
    op.drop_index("ix_courts_demo_id", table_name="courts")
    op.drop_constraint("fk_courts_demo", "courts", type_="foreignkey")
    op.drop_column("courts", "demo_id")
    op.drop_column("courts", "active")

    op.drop_index("ix_users_demo_id", table_name="users")
    op.drop_constraint("fk_users_demo", "users", type_="foreignkey")
    for column in ["demo_id", "created_at", "active"]:
        op.drop_column("users", column)
    op.drop_table("demo_spaces")
