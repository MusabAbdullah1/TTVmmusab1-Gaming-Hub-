
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const roles = [
  {
    key: "PLATFORM_OWNER",
    name: "مالك المنصة",
    description: "الصلاحية العليا للتحكم الكامل بالمنصة.",
  },
  {
    key: "ADMINISTRATOR",
    name: "مدير",
    description: "إدارة الألعاب والمحتوى والإعدادات والعمليات.",
  },
  {
    key: "MODERATOR",
    name: "مشرف",
    description: "الإشراف على الغرف واللاعبين والدردشة والبلاغات.",
  },
  {
    key: "PLAYER",
    name: "لاعب",
    description: "الصلاحيات الأساسية لاستخدام المنصة واللعب.",
  },
];

const permissions = [
  // إدارة المنصة
  { key: "platform.manage", name: "إدارة المنصة" },

  // الألعاب
  { key: "games.view", name: "عرض الألعاب" },
  { key: "games.create", name: "إضافة الألعاب" },
  { key: "games.update", name: "تعديل الألعاب" },
  { key: "games.toggle", name: "تفعيل وتعطيل الألعاب" },
  { key: "games.delete", name: "حذف الألعاب" },

  // اللاعبين والحسابات
  { key: "users.view", name: "عرض اللاعبين" },
  { key: "users.update", name: "تعديل حسابات اللاعبين" },
  { key: "users.suspend", name: "إيقاف حسابات اللاعبين" },
  { key: "users.moderate", name: "اتخاذ إجراءات إشرافية على اللاعبين" },

  // الغرف
  { key: "rooms.view", name: "عرض الغرف" },
  { key: "rooms.create", name: "إنشاء الغرف" },
  { key: "rooms.join", name: "الانضمام إلى الغرف" },
  { key: "rooms.manage_own", name: "إدارة الغرف الخاصة" },
  { key: "rooms.manage", name: "إدارة جميع الغرف" },
  { key: "rooms.close", name: "إغلاق الغرف" },
  { key: "rooms.kick", name: "طرد اللاعبين من الغرف" },

  // الدردشة والبلاغات
  { key: "chat.send", name: "إرسال الرسائل" },
  { key: "chat.view", name: "عرض المحادثات" },
  { key: "chat.moderate", name: "الإشراف على المحادثات" },
  { key: "chat.delete", name: "حذف الرسائل" },
  { key: "reports.view", name: "عرض البلاغات" },
  { key: "reports.manage", name: "معالجة البلاغات" },

  // محتوى الموقع والتصميم
  { key: "content.manage", name: "إدارة محتوى الموقع" },
  { key: "media.manage", name: "إدارة الصور والملفات" },
  { key: "design.manage", name: "إدارة التصميم والألوان" },

  // الإعدادات
  { key: "settings.view", name: "عرض إعدادات المنصة" },
  { key: "settings.manage", name: "تعديل إعدادات المنصة" },

  // الأدوار والصلاحيات
  { key: "roles.view", name: "عرض الأدوار والصلاحيات" },
  { key: "roles.manage_custom", name: "إدارة الأدوار المخصصة" },
  { key: "roles.assign_non_owner", name: "تعيين الأدوار غير العليا" },

  // سجل التدقيق
  { key: "audit.read", name: "عرض سجل التدقيق" },
  { key: "audit.read_moderation", name: "عرض سجل الإشراف" },

  // الحساب واللعب والنقاط
  { key: "profile.view", name: "عرض الحساب الشخصي" },
  { key: "profile.update", name: "تعديل الحساب الشخصي" },
  { key: "game.play", name: "اللعب" },
  { key: "points.view", name: "عرض النقاط" },
  { key: "points.earn", name: "كسب النقاط" },
  { key: "rewards.view", name: "عرض المكافآت" },
  { key: "rewards.redeem", name: "استبدال المكافآت" },
];

const rolePermissionKeys: Record<string, string[]> = {
  PLATFORM_OWNER: permissions.map((permission) => permission.key),

  ADMINISTRATOR: [
    "games.view",
    "games.create",
    "games.update",
    "games.toggle",
    "games.delete",
    "users.view",
    "users.update",
    "users.suspend",
    "rooms.view",
    "rooms.manage",
    "rooms.close",
    "rooms.kick",
    "chat.view",
    "chat.moderate",
    "chat.delete",
    "reports.view",
    "reports.manage",
    "content.manage",
    "media.manage",
    "design.manage",
    "settings.view",
    "settings.manage",
    "roles.view",
    "roles.manage_custom",
    "roles.assign_non_owner",
    "audit.read",
    "profile.view",
    "profile.update",
    "game.play",
    "points.view",
    "points.earn",
    "rewards.view",
    "rewards.redeem",
  ],

  MODERATOR: [
    "users.view",
    "users.moderate",
    "rooms.view",
    "rooms.manage",
    "rooms.close",
    "rooms.kick",
    "chat.view",
    "chat.moderate",
    "chat.delete",
    "reports.view",
    "reports.manage",
    "audit.read_moderation",
    "profile.view",
    "profile.update",
    "game.play",
    "points.view",
    "points.earn",
    "rewards.view",
    "rewards.redeem",
  ],

  PLAYER: [
    "rooms.create",
    "rooms.join",
    "rooms.manage_own",
    "chat.send",
    "profile.view",
    "profile.update",
    "game.play",
    "points.view",
    "points.earn",
    "rewards.view",
    "rewards.redeem",
  ],
};

async function main() {
  // إنشاء اللعبة الأساسية أو تحديثها
  const game = await prisma.game.upsert({
    where: {
      key: "draw-guess",
    },
    update: {
      name: "Draw & Guess",
      enabled: true,
    },
    create: {
      key: "draw-guess",
      name: "Draw & Guess",
      enabled: true,
      config: {
        minPlayers: 2,
        maxPlayers: 12,
        defaultRounds: 5,
        defaultRoundDuration: 80,
      },
    },
  });

  console.log("Game seeded successfully:", game.name);

  // إنشاء الأدوار النظامية
  const roleRecords = new Map<string, string>();

  for (const role of roles) {
    const savedRole = await prisma.role.upsert({
      where: { key: role.key },
      update: {
        name: role.name,
        description: role.description,
        isSystem: true,
      },
      create: {
        ...role,
        isSystem: true,
      },
    });

    roleRecords.set(role.key, savedRole.id);
  }

  // إنشاء الصلاحيات أو تحديث بياناتها
  const permissionRecords = new Map<string, string>();

  for (const permission of permissions) {
    const savedPermission = await prisma.permission.upsert({
      where: { key: permission.key },
      update: {
        name: permission.name,
      },
      create: permission,
    });

    permissionRecords.set(permission.key, savedPermission.id);
  }

  // مزامنة صلاحيات كل دور
  for (const [roleKey, permissionKeys] of Object.entries(rolePermissionKeys)) {
    const roleId = roleRecords.get(roleKey);

    if (!roleId) {
      throw new Error(`Role not found: ${roleKey}`);
    }

    await prisma.rolePermission.deleteMany({
      where: { roleId },
    });

    const assignments = permissionKeys.map((permissionKey) => {
      const permissionId = permissionRecords.get(permissionKey);

      if (!permissionId) {
        throw new Error(`Permission not found: ${permissionKey}`);
      }

      return {
        roleId,
        permissionId,
      };
    });

    if (assignments.length > 0) {
      await prisma.rolePermission.createMany({
        data: assignments,
        skipDuplicates: true,
      });
    }

    console.log(
      `Role ${roleKey}: ${assignments.length} permissions synchronized.`,
    );
  }

  console.log("Roles and permissions seeded successfully.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
     throw error;  })
  .finally(async () => {
    await prisma.$disconnect();
  });
