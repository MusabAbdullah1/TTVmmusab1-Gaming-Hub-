import "reflect-metadata";
import * as dotenv from "dotenv";
import * as path from "path";
import { Prisma, PrismaClient } from "@hub/database";

dotenv.config({
  path: path.resolve(__dirname, "../../../.env"),
});

async function main() {
  const args = process.argv.slice(2);
  const emailIndex = args.indexOf("--email");
  const email = emailIndex >= 0 ? args[emailIndex + 1]?.trim().toLowerCase() : "";
  const confirmed = args.includes("--confirm");

  if (args.filter((arg) => arg === "--email").length !== 1) {
    throw new Error("يجب تحديد --email مرة واحدة فقط.");
  }

  if (args.filter((arg) => arg === "--confirm").length > 1) {
    throw new Error("لا يمكن تكرار --confirm.");
  }

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === "--email") {
      if (!args[index + 1] || args[index + 1].startsWith("--")) {
        throw new Error("قيمة --email غير موجودة أو غير صالحة.");
      }
      index += 1;
      continue;
    }

    if (argument === "--confirm") {
      continue;
    }

    throw new Error("تم تمرير وسيط غير معروف.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("صيغة البريد الإلكتروني غير صحيحة.");
  }

  if (!email || email.startsWith("--")) {
    throw new Error("حدد الحساب باستخدام --email.");
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL غير موجود.");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("يُمنع تشغيل أداة التهيئة في بيئة الإنتاج.");
  }

  let databaseUrl: URL;
  try {
    databaseUrl = new URL(process.env.DATABASE_URL);
  } catch {
    throw new Error("تعذر التحقق من عنوان قاعدة البيانات.");
  }

  if (
    databaseUrl.protocol !== "postgresql:" &&
    databaseUrl.protocol !== "postgres:"
  ) {
    throw new Error("نوع قاعدة البيانات غير مسموح.");
  }

  if (!["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname)) {
    throw new Error("الأداة تسمح فقط بقاعدة بيانات على الجهاز المحلي.");
  }

  const prisma = new PrismaClient();

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { email },
          select: {
            id: true,
            emailVerifiedAt: true,
          },
        });

        if (!user) {
          throw new Error("الحساب المحدد غير موجود.");
        }

        if (!user.emailVerifiedAt) {
          throw new Error("البريد الإلكتروني للحساب غير موثّق.");
        }

        const ownerRole = await tx.role.findUnique({
          where: { key: "PLATFORM_OWNER" },
          select: { id: true },
        });

        if (!ownerRole) {
          throw new Error("دور PLATFORM_OWNER غير موجود. لم يتم إجراء أي تغيير.");
        }

        const existingOwners = await tx.userRole.findMany({
          where: {
            role: {
              is: { key: "PLATFORM_OWNER" },
            },
          },
          select: { userId: true },
        });

        if (existingOwners.length > 0) {
          throw new Error("يوجد مالك للمنصة بالفعل. تم رفض التعيين.");
        }

        if (!confirmed) {
          return "الفحص ناجح. لم يتم إجراء أي تغيير. أعد التشغيل مع --confirm للتعيين.";
        }

        await tx.userRole.create({
          data: {
            userId: user.id,
            roleId: ownerRole.id,
            assignedBy: "SYSTEM_BOOTSTRAP",
          },
        });

        return "تم إسناد دور PLATFORM_OWNER للحساب المحدد بنجاح.";
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );

    console.log(result);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  console.error("فشلت العملية أو أحد شروط الأمان. لم يتم اعتماد التعيين.");
  process.exitCode = 1;
});


