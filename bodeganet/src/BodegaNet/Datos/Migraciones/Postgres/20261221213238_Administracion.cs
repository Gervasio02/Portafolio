using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace BodegaNet.Datos.Migraciones.Postgres
{
    /// <inheritdoc />
    public partial class Administracion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "Activo",
                table: "Usuarios",
                type: "boolean",
                nullable: false,
                // Las cuentas y bodegas que ya existen siguen activas.
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "Sello",
                table: "Usuarios",
                type: "character varying(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "UltimoAcceso",
                table: "Usuarios",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OperacionId",
                table: "Movimientos",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Activa",
                table: "Bodegas",
                type: "boolean",
                nullable: false,
                // Las cuentas y bodegas que ya existen siguen activas.
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "Actividades",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Fecha = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Categoria = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    UsuarioId = table.Column<int>(type: "integer", nullable: true),
                    Usuario = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Detalle = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Actividades", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Actividades_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "Usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Movimientos_Fecha",
                table: "Movimientos",
                column: "Fecha");

            migrationBuilder.CreateIndex(
                name: "IX_Movimientos_OperacionId_BodegaId",
                table: "Movimientos",
                columns: new[] { "OperacionId", "BodegaId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Actividades_Fecha",
                table: "Actividades",
                column: "Fecha");

            migrationBuilder.CreateIndex(
                name: "IX_Actividades_UsuarioId",
                table: "Actividades",
                column: "UsuarioId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Actividades");

            migrationBuilder.DropIndex(
                name: "IX_Movimientos_Fecha",
                table: "Movimientos");

            migrationBuilder.DropIndex(
                name: "IX_Movimientos_OperacionId_BodegaId",
                table: "Movimientos");

            migrationBuilder.DropColumn(
                name: "Activo",
                table: "Usuarios");

            migrationBuilder.DropColumn(
                name: "Sello",
                table: "Usuarios");

            migrationBuilder.DropColumn(
                name: "UltimoAcceso",
                table: "Usuarios");

            migrationBuilder.DropColumn(
                name: "OperacionId",
                table: "Movimientos");

            migrationBuilder.DropColumn(
                name: "Activa",
                table: "Bodegas");
        }
    }
}
