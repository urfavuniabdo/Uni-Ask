using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAsk.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddFormSharing : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "StatsToken",
                table: "Forms",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "ViewerCreatedAt",
                table: "Forms",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ViewerPassword",
                table: "Forms",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ViewerUserId",
                table: "Forms",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ViewerUsername",
                table: "Forms",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RestrictedFormId",
                table: "AspNetUsers",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Forms_StatsToken",
                table: "Forms",
                column: "StatsToken");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Forms_StatsToken",
                table: "Forms");

            migrationBuilder.DropColumn(
                name: "StatsToken",
                table: "Forms");

            migrationBuilder.DropColumn(
                name: "ViewerCreatedAt",
                table: "Forms");

            migrationBuilder.DropColumn(
                name: "ViewerPassword",
                table: "Forms");

            migrationBuilder.DropColumn(
                name: "ViewerUserId",
                table: "Forms");

            migrationBuilder.DropColumn(
                name: "ViewerUsername",
                table: "Forms");

            migrationBuilder.DropColumn(
                name: "RestrictedFormId",
                table: "AspNetUsers");
        }
    }
}
