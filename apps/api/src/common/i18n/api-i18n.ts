import type { ValidationError } from "class-validator";

export const SUPPORTED_API_LOCALES = ["ar", "en"] as const;
export type ApiLocale = (typeof SUPPORTED_API_LOCALES)[number];

const translations = {
  ar: {
    validation: {
      isString: "يجب أن تكون القيمة نصًا",
      isEmail: "يرجى إدخال بريد إلكتروني صحيح",
      minLength: "القيمة أقصر من الحد المسموح",
      maxLength: "القيمة أطول من الحد المسموح",
      matchesRegistrationUsername: "يجب أن يبدأ اسم المستخدم بحرف إنجليزي صغير، ويسمح بالأحرف الصغيرة والأرقام والشرطة السفلية فقط",
      matchesProfileUsername: "اسم المستخدم يسمح بالأحرف الإنجليزية الكبيرة والصغيرة والأرقام والشرطة السفلية فقط",
      matchesPassword: "يجب أن تحتوي كلمة المرور على حرف كبير وحرف صغير ورقم",
      whitelistValidation: "هذا الحقل غير مسموح به",
      isDefined: "هذا الحقل مطلوب",
      isNotEmpty: "هذا الحقل مطلوب",
      isBoolean: "يجب أن تكون القيمة منطقية",
      isNumber: "يجب أن تكون القيمة رقمًا",
      isInt: "يجب أن تكون القيمة عددًا صحيحًا",
      isUrl: "يرجى إدخال رابط صحيح",
      isUUID: "القيمة ليست UUID صالحًا",
      unknown: "قيمة غير صالحة",
    },
  },
  en: {
    ACCOUNT_CREATED_CHECK_EMAIL: "Account created. Please check your email to verify your account.",
    GAME_SETTINGS_MUST_BE_OBJECT: "Game settings must be a JSON object.",
    GAME_CONFIGURATION_INVALID: "Game configuration is invalid.",
    ROUND_COMPLETION_REJECTED: "Round cannot be completed.",
    GAME_START_REJECTED: "Game cannot be started.",
    ROUND_START_REJECTED: "Round cannot be started.",
    validation: {
      isString: "Must be a string",
      isEmail: "Must be a valid email address",
      minLength: "Value is shorter than allowed",
      maxLength: "Value is longer than allowed",
      matchesRegistrationUsername: "Username must start with a lowercase letter and contain only lowercase letters, numbers and underscores",
      matchesProfileUsername: "Username can only contain English letters, numbers and underscores",
      matchesPassword: "Password must contain an uppercase letter, a lowercase letter and a number",
      whitelistValidation: "This field is not allowed",
      isDefined: "This field is required",
      isNotEmpty: "This field is required",
      isBoolean: "Must be a boolean",
      isNumber: "Must be a number",
      isInt: "Must be an integer",
      isUrl: "Must be a valid URL",
      isUUID: "Must be a valid UUID",
      unknown: "Invalid value",
    },
  },
} as const;

export function resolveApiLocale(acceptLanguage?: string | string[]): ApiLocale {
  if (
    !acceptLanguage ||
    (Array.isArray(acceptLanguage) && acceptLanguage.length === 0)
  ) {
    return "ar";
  }

  const value = Array.isArray(acceptLanguage)
    ? acceptLanguage.join(",")
    : acceptLanguage;

  if (!value.trim()) return "ar";

  const candidates = value
    .split(",")
    .map((part, index) => {
      const segments = part.trim().toLowerCase().split(";");
      const language = segments[0]?.trim();

      if (!language) return null;

      const qualityPart = segments
        .slice(1)
        .find((segment) => /^\s*q\s*=/.test(segment));

      let quality = 1;

      if (qualityPart) {
        const rawQuality = qualityPart.split("=")[1]?.trim();

        if (
          !rawQuality ||
          !/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(rawQuality)
        ) {
          return null;
        }

        quality = Number(rawQuality);
      }

      if (quality <= 0) return null;

      return { language: language.split("-")[0], quality, index };
    })
    .filter(
      (candidate): candidate is {
        language: string;
        quality: number;
        index: number;
      } => candidate !== null,
    )
    .sort((a, b) => b.quality - a.quality || a.index - b.index);

  for (const candidate of candidates) {
    const supportedLocale = SUPPORTED_API_LOCALES.find(
      (locale) => locale === candidate.language,
    );

    if (supportedLocale) return supportedLocale;
  }

  return "en";
}
type ValidationMessageKey = keyof typeof translations.en.validation;

function getValidationMessage(locale: ApiLocale, key: ValidationMessageKey): string {
  const localized = translations[locale].validation as Partial<Record<ValidationMessageKey, string>>;
  const fallback = translations.en.validation as Record<ValidationMessageKey, string>;
  return localized[key] ?? fallback[key] ?? fallback.unknown;
}

function translateConstraint(
  locale: ApiLocale,
  constraint: string,
  error: ValidationError,
): string {
  const translationKey = error.contexts?.[constraint]?.translationKey;
  const key =
    typeof translationKey === "string" && translationKey in translations.en.validation
      ? (translationKey as ValidationMessageKey)
      : constraint in translations.en.validation
        ? (constraint as ValidationMessageKey)
        : "unknown";

  return getValidationMessage(locale, key);
}

export function translateValidationErrors(
  errors: ValidationError[],
  locale: ApiLocale,
): string[] {
  const messages: string[] = [];

  const visit = (error: ValidationError) => {
    if (error.constraints) {
      for (const constraint of Object.keys(error.constraints)) {
        messages.push(translateConstraint(locale, constraint, error));
      }
    }

    for (const child of error.children ?? []) visit(child);
  };

  for (const error of errors) visit(error);

  return messages.length > 0 ? messages : [getValidationMessage(locale, "unknown")];
}
export const apiMessages = {
  ar: {
    ACCOUNT_CREATED_CHECK_EMAIL: "تم إنشاء الحساب. يرجى التحقق من بريدك الإلكتروني لتأكيد الحساب.",
    GAME_SETTINGS_MUST_BE_OBJECT: "يجب أن تكون إعدادات اللعبة كائن JSON صالحًا.",
    GAME_CONFIGURATION_INVALID: "إعدادات اللعبة غير صالحة.",
    ROUND_COMPLETION_REJECTED: "تعذّر إكمال الجولة.",
    GAME_START_REJECTED: "تعذّر بدء اللعبة.",
    ROUND_START_REJECTED: "تعذّر بدء الجولة.",
    EMAIL_VERIFIED_SUCCESSFULLY: "تم تأكيد البريد الإلكتروني بنجاح",
    VERIFICATION_EMAIL_RESENT: "تم إرسال رسالة التحقق مجددًا",
    PASSWORD_RESET_SUCCESSFULLY: "تمت إعادة تعيين كلمة المرور بنجاح",
    ROOM_LEFT_SUCCESSFULLY: "تمت مغادرة الغرفة",
    PLAYER_KICKED_FROM_ROOM_SUCCESSFULLY: "تم طرد اللاعب من الغرفة",
    PRIMARY_OWNER_ACCESS_REQUIRED: "يلزم توفر صلاحية المالك الأساسي النشطة",
    PLATFORM_OWNER_MEMBERSHIP_REQUIRED: "يلزم توفر عضوية مالك منصة نشطة",
    OWNERSHIP_PASSWORD_LOCKED: "تم قفل التحقق من كلمة المرور لمدة 30 دقيقة",
    OWNERSHIP_PASSWORD_INVALID: "كلمة المرور غير صحيحة",
    OWNERSHIP_NOT_INITIALIZED: "لم تتم تهيئة ملكية المنصة",
    OWNERSHIP_TARGET_USER_NOT_SPECIFIED: "لم يتم تحديد المستخدم المستهدف",
    OWNERSHIP_TARGET_OWNER_NOT_SPECIFIED: "لم يتم تحديد المالك المستهدف",
    OWNERSHIP_OWNER_NOT_SPECIFIED: "لم يتم تحديد المالك",
    OWNERSHIP_REASON_TOO_SHORT: "يجب ألا يقل السبب عن 10 أحرف",
    OWNER_SELF_APPOINTMENT_FORBIDDEN: "لا يمكن للمالك الأساسي تعيين نفسه",
    OWNERSHIP_PROCESS_ACTIVE: "لا يمكن تنفيذ العملية أثناء وجود عملية ملكية نشطة",
    OWNERSHIP_TARGET_USER_NOT_FOUND: "المستخدم المستهدف غير موجود",
    OWNER_ALREADY_ACTIVE: "المستخدم عضو نشط بالفعل في ملاك المنصة",
    OWNER_MEMBERSHIP_SUSPENDED: "عضوية المالك معلقة ولا يمكن تعيينه مجددًا",
    OWNER_MEMBERSHIP_NOT_FOUND: "عضوية المالك غير موجودة",
    OWNER_SELF_REMOVAL_FORBIDDEN: "لا يمكن للمالك الأساسي إزالة نفسه",
    PRIMARY_OWNER_REMOVAL_REQUIRES_TRANSFER: "تتطلب إزالة المالك الأساسي إتمام عملية نقل الملكية",
    OWNER_MEMBERSHIP_NOT_ACTIVE: "لا يمكن إزالة أو تعليق إلا عضوية مالك نشطة",
    BACKUP_OWNER_REFERENCE_INCONSISTENT: "مرجع المالك الاحتياطي غير متطابق",
    PRIMARY_OWNER_SUSPENSION_FORBIDDEN: "لا يمكن تعليق المالك الأساسي",
    OWNER_MEMBERSHIP_TYPE_UNSUPPORTED: "نوع عضوية المالك غير مدعوم",
    PRIMARY_OWNER_RESTORATION_FORBIDDEN: "لا يمكن استعادة عضوية المالك الأساسي بهذه العملية",
    OWNER_MEMBERSHIP_NOT_SUSPENDED: "لا يمكن استعادة إلا عضوية مالك معلقة",
    BACKUP_OWNER_CANNOT_BE_PRIMARY: "لا يمكن تعيين المالك الأساسي كمالك احتياطي",
    BACKUP_OWNER_TARGET_INVALID: "يجب أن يكون المالك الاحتياطي مالكًا عاديًا ونشطًا",
    BACKUP_OWNER_ALREADY_ASSIGNED: "هذا المالك معين بالفعل كمالك احتياطي",
    BACKUP_OWNER_STATE_INCONSISTENT: "حالة المالك الاحتياطي الحالي غير متسقة",
    OWNERSHIP_TRANSFER_ALREADY_ACTIVE: "توجد عملية ملكية أخرى نشطة بالفعل",
    OWNERSHIP_TRANSFER_TARGET_INVALID: "يجب اختيار مالك عادي آخر ونشط لنقل الملكية إليه",
    OWNERSHIP_TRANSFER_NOT_ACTIVE: "لا توجد عملية نقل ملكية طوعية نشطة",
    OWNERSHIP_TRANSFER_NOT_CANCELLABLE: "لا يمكن إلغاء عملية نقل الملكية الحالية",
    OWNERSHIP_TRANSFER_NOT_PENDING: "لم تعد عملية نقل الملكية معلقة",
    IDEMPOTENCY_KEY_HEADER_COUNT_INVALID: "يجب إرسال ترويسة Idempotency-Key واحدة فقط",
    IDEMPOTENCY_KEY_HEADER_INVALID: "ترويسة Idempotency-Key غير صالحة",
    IDEMPOTENCY_KEY_EMPTY: "لا يمكن أن تكون قيمة Idempotency-Key فارغة",
    IDEMPOTENCY_KEY_TOO_LONG: "يجب ألا يتجاوز Idempotency-Key 128 حرفًا",
    GUEST_SESSION_NOT_FOUND: "جلسة الضيف غير موجودة",
    GUEST_SESSION_INVALID_OR_EXPIRED: "جلسة الضيف منتهية الصلاحية أو غير صالحة",
    PLAYER_SESSION_NOT_FOUND_OR_EXPIRED: "جلسة اللاعب غير موجودة أو منتهية الصلاحية",
    SESSION_NOT_FOUND: "الجلسة غير موجودة",
    USER_NOT_FOUND: "المستخدم غير موجود",
    INVALID_IMAGE_TYPE: "يُسمح فقط بصور JPG وPNG وWEBP وGIF",
    IMAGE_REQUIRED: "يرجى اختيار صورة",
    INVALID_IMAGE_PURPOSE: "نوع الصورة غير صالح",
    INVALID_PLAYER_IDENTITY: "هوية اللاعب غير صالحة",
    INVALID_ACCOUNT_IDENTITY: "بيانات هوية الحساب غير صالحة",
    INVALID_GUEST_IDENTITY: "بيانات هوية الزائر غير صالحة",
    UNSUPPORTED_PLAYER_IDENTITY_TYPE: "نوع هوية اللاعب غير مدعوم",
    MATCH_AND_ROUND_IDS_REQUIRED: "معرّف المباراة ومعرّف الجولة مطلوبان",
    MATCH_NOT_FOUND: "المباراة غير موجودة",
    ROOM_NOT_FOUND: "الغرفة غير موجودة",
    ROOM_MEMBERSHIP_REQUIRED: "يجب أن تكون عضوًا في هذه الغرفة",
    ROOM_HOST_PERMISSION_REQUIRED: "هذه الصلاحية متاحة لمضيف الغرفة فقط",
    ROOM_SELF_KICK_FORBIDDEN: "لا يمكنك طرد نفسك",
    ROOM_PLAYER_NOT_FOUND: "اللاعب غير موجود في الغرفة",
    ROOM_READY_CHANGE_NOT_ALLOWED: "لا يمكن تغيير الجاهزية الآن",
    GAME_NOT_FOUND_OR_DISABLED: "اللعبة غير موجودة أو غير مفعّلة",
    ROOM_PLAYER_COUNT_INVALID: "عدد اللاعبين يجب أن يكون بين 2 و12",
    ROOM_NOT_ACCEPTING_PLAYERS: "الغرفة لا تستقبل لاعبين حاليًا",
    ROOM_FULL: "الغرفة مكتملة",
    ROOM_CODE_REQUIRED: "رمز الغرفة مطلوب",
    TIMER_DURATION_INVALID: "يجب أن تكون مدة المؤقت عددًا صحيحًا موجبًا لا يتجاوز 30 يومًا",
    TIMER_OPERATIONS_REQUIRE_ACTIVE_MATCH: "لا يمكن تنفيذ عمليات المؤقت إلا أثناء نشاط المباراة",
    TIMER_NOT_FOUND: "المؤقت غير موجود",
    TIMER_NOT_CANCELLABLE: "لا يمكن إلغاء المؤقت إلا إذا كان مجدولًا أو قيد التشغيل أو متوقفًا مؤقتًا",
    PAUSED_TIMER_NO_REMAINING_TIME: "لا يوجد وقت متبقٍ في المؤقت المتوقف مؤقتًا",
    EXPIRED_TIMER_CANNOT_EXTEND: "لا يمكن تمديد مؤقت انتهت مدته",
    TIMER_NOT_EXTENDABLE: "لا يمكن تمديد المؤقت إلا إذا كان قيد التشغيل أو متوقفًا مؤقتًا",
    TIMER_NOT_PAUSED_WITH_REMAINING_TIME: "لا يمكن استئناف المؤقت إلا إذا كان متوقفًا مؤقتًا ولديه وقت متبقٍ",
    TIMER_ALREADY_EXPIRED_CANNOT_PAUSE: "انتهت مدة المؤقت بالفعل ولا يمكن إيقافه مؤقتًا",
    TIMER_NOT_RUNNING: "لا يمكن إيقاف المؤقت مؤقتًا إلا إذا كان قيد التشغيل",
    INVALID_TIMER_CANCELLATION_TIMESTAMP: "وقت إلغاء المؤقت غير صالح",
    ACTIVE_RECONNECT_TIMER_EXISTS: "يوجد بالفعل مؤقت إعادة اتصال نشط لهذا المشارك",
    TIMER_PARTICIPANT_NOT_IN_MATCH: "المشارك المحدد لا ينتمي إلى هذه المباراة",
    ROUND_TIMER_REQUIRES_ACTIVE_ROUND: "لا يمكن بدء مؤقت الجولة إلا عندما تكون الجولة قيد التنفيذ",
    TIMER_ROUND_NOT_IN_MATCH: "الجولة المحددة لا تنتمي إلى هذه المباراة",
    ROUND_TIMER_REQUIRES_ROUND_ID: "يتطلب مؤقت الجولة تحديد معرف الجولة",
    UNSUPPORTED_TIMER_TYPE: "نوع المؤقت غير مدعوم",
    ROUND_PLACEMENTS_DENSE_RANKING_REQUIRED: "يجب أن تستخدم مراكز الجولة ترتيبًا متتابعًا يبدأ من 1",
    ROUND_PLACEMENT_INVALID: "يجب أن يكون ترتيب الجولة فارغًا أو عددًا صحيحًا موجبًا ضمن نطاق 32 بت",
    ROUND_RESULT_PARTICIPANT_INVALID: "تتضمن نتائج الجولة مشاركًا غير معروف أو مكررًا",
    ROUND_RESULT_PARTICIPANT_NOT_FOUND: "لم يتم العثور على المشارك في نتيجة الجولة",
    ROUND_PARTICIPANTS_INVALID: "تحتوي قائمة المشاركين في المباراة على بيانات غير صالحة أو مكررة",
    ROUND_RESULT_CONTEXT_INVALID: "بيانات المباراة أو الجولة أو وقت الإكمال غير صالحة",
    ROUND_RESULT_PROPOSAL_INVALID: "مقترح نتائج الجولة أو حالة الجولة غير صالح",
    ROUND_DURATION_INVALID: "أعادت وحدة اللعبة مدة جولة غير صالحة",
    ROUND_START_PROPOSAL_INVALID: "أعادت وحدة اللعبة مقترح جولة غير صالح",
    PREVIOUS_ROUNDS_NOT_COMPLETED: "يجب إكمال الجولات السابقة أو تخطيها أولًا",
    ROUND_ALREADY_IN_PROGRESS: "توجد جولة قيد التنفيذ بالفعل",
    MATCH_ROUND_NUMBERING_GAP: "يوجد تسلسل غير مكتمل في ترقيم جولات المباراة",
    ONLY_ROOM_HOST_CAN_START_ROUND: "مضيف الغرفة فقط يمكنه بدء الجولة",
    MATCH_NOT_IN_PROGRESS_FOR_ROUND_START: "يجب أن تكون المباراة قيد التنفيذ لبدء جولة",
    ROUND_COMPLETION_PROPOSAL_INVALID: "أعادت وحدة اللعبة مقترحًا غير صالح لإكمال الجولة",
    ROUND_NOT_IN_PROGRESS_FOR_COMPLETION: "يجب أن تكون الجولة قيد التنفيذ حتى يمكن إكمالها",
    MATCH_ACTIVE_ROUND_COUNT_INVALID: "يجب أن تحتوي المباراة على جولة نشطة واحدة بالضبط لإكمالها",
    ONLY_ROOM_HOST_CAN_COMPLETE_ROUND: "مضيف الغرفة فقط يمكنه إكمال الجولة",
    MATCH_NOT_IN_PROGRESS_FOR_ROUND_COMPLETION: "يجب أن تكون المباراة قيد التنفيذ لإكمال الجولة",
    ONLY_ROOM_HOST_CAN_CANCEL_MATCH: "مضيف الغرفة فقط يمكنه إلغاء هذه المباراة",
    SYSTEM_CANCELLATION_REQUIRES_IN_PROGRESS: "يتطلب إلغاء المباراة بواسطة النظام أن تكون قيد التنفيذ",
    MATCH_CANNOT_BE_CANCELLED: "لا يمكن إلغاء المباراة في حالتها الحالية",
    ONLY_ROOM_HOST_CAN_ABANDON_MATCH: "مضيف الغرفة فقط يمكنه التخلي عن هذه المباراة",
    MATCH_PLAYER_IDENTITY_REQUIRED: "هوية اللاعب مطلوبة",
    SYSTEM_ABANDONMENT_REQUIRES_IN_PROGRESS: "يتطلب التخلي عن المباراة بواسطة النظام أن تكون قيد التنفيذ",
    MATCH_CANNOT_BE_ABANDONED: "لا يمكن التخلي عن المباراة في حالتها الحالية",
    MATCH_TERMINATION_REASON_INVALID: "يجب أن يتراوح سبب إنهاء المباراة بين حرف واحد و200 حرف",
    MATCH_CONFIGURATION_INVALID: "يجب أن يكون إعداد المباراة كائن JSON صالحًا",
    GAME_INITIAL_STATE_INVALID: "أعادت وحدة اللعبة حالة ابتدائية غير صالحة",
    GAME_INITIAL_STATE_NOT_JSON_COMPATIBLE: "يجب أن تعيد وحدة اللعبة حالة ابتدائية متوافقة مع JSON",
    GAME_MODULE_DISABLED: "وحدة اللعبة غير مفعّلة",
    MATCH_NOT_IN_PROGRESS_FOR_COMPLETION: "يجب أن تكون المباراة قيد التنفيذ حتى يمكن إكمالها",
    COMMAND_ID_REQUIRED: "معرّف الأمر مطلوب",
    MATCH_PLACEMENTS_DENSE_RANKING_REQUIRED: "يجب أن تستخدم المراكز ترتيبًا متتابعًا يبدأ من 1",
    MATCH_RESULTS_PARTICIPANTS_MISSING: "تفتقد النتائج مشاركًا واحدًا أو أكثر من المشاركين في المباراة",
    MATCH_RESULT_PARTICIPANT_DUPLICATED: "تتضمن النتائج مشاركًا غير معروف أو مكررًا",
    MATCH_RESULT_PARTICIPANT_INVALID: "يجب أن تشير كل نتيجة إلى مشارك صالح",
    MATCH_RESULTS_COUNT_INVALID: "يجب أن تتضمن النتائج نتيجة واحدة بالضبط لكل مشارك في المباراة",
    MATCH_PARTICIPANT_PLACEMENT_INVALID: "يجب أن يكون ترتيب كل مشارك عددًا صحيحًا موجبًا ضمن نطاق 32 بت",
    MATCH_PARTICIPANT_SCORE_INVALID: "يجب أن تكون نتيجة كل مشارك عددًا صحيحًا صالحًا ضمن نطاق 32 بت",
    ALL_MATCH_PARTICIPANTS_MUST_BE_ACTIVE: "يجب أن يكون جميع المشاركين في المباراة نشطين",
    ONLY_ROOM_HOST_CAN_START_MATCH: "مضيف الغرفة فقط يمكنه بدء المباراة",
    MATCH_NOT_CREATED: "لا يمكن بدء المباراة لأنها ليست في حالة الإنشاء",
    MATCH_ID_REQUIRED: "معرّف المباراة مطلوب",
    PARTICIPANT_ID_REQUIRED: "معرّف المشارك مطلوب",
    PARTICIPANT_NOT_IN_MATCH: "المشارك المحدد لا ينتمي إلى هذه المباراة",
    CANNOT_CHANGE_OTHER_PARTICIPANT_CONNECTION: "يمكن للاعبين تغيير حالة اتصالهم فقط",
    PARTICIPANT_NOT_ACTIVE: "المشارك ليس نشطًا حاليًا",
    PARTICIPANT_NOT_DISCONNECTED: "المشارك غير منقطع الاتصال حاليًا",
    RECONNECT_GRACE_PERIOD_EXPIRED: "انتهت فترة السماح لإعادة اتصال المشارك",
    MATCH_NOT_IN_PROGRESS_FOR_CONNECTION: "لا يمكن تغيير حالة اتصال المشارك إلا أثناء مباراة قيد التنفيذ",
    ROOM_ALREADY_HAS_ACTIVE_MATCH: "توجد مباراة نشطة بالفعل في هذه الغرفة",
    ROOM_PARTICIPANT_COUNT_EXCEEDS_CAPACITY: "عدد المشاركين يتجاوز سعة الغرفة",
    PARTICIPANT_COUNT_GAME_REQUIREMENTS: "عدد المشاركين لا يتوافق مع متطلبات اللعبة",
    ALL_PARTICIPANTS_MUST_BE_READY: "يجب أن يكون جميع المشاركين مستعدين",
    MATCH_REQUIRES_PARTICIPANTS: "تتطلب المباراة وجود مشاركين",
    GAME_DISABLED: "اللعبة غير مفعّلة",
    ONLY_ROOM_HOST_CAN_CREATE_MATCH: "المضيف الحالي للغرفة فقط يمكنه إنشاء مباراة",
    ROOM_NOT_AVAILABLE_FOR_MATCH_CREATION: "الغرفة غير متاحة لإنشاء مباراة",
    ROOM_ACTIVE_MATCH_NOT_FOUND: "لا توجد مباراة نشطة لهذه الغرفة",
    ROOM_MULTIPLE_ACTIVE_MATCHES: "توجد عدة مباريات نشطة لهذه الغرفة",
    MATCH_HAS_NO_ROOM: "المباراة غير مرتبطة بغرفة",
    MATCH_ROOM_CHANGED: "تغيرت الغرفة المرتبطة بالمباراة أثناء تنفيذ العملية",
    MATCH_NOT_IN_PROGRESS: "لا يمكن تخطي جولة إلا في مباراة قيد التنفيذ",
    ONLY_HOST_CAN_SKIP_ROUND: "مضيف الغرفة فقط يمكنه تخطي الجولة",
    ROUND_NOT_FOUND: "الجولة غير موجودة في هذه المباراة",
    INVALID_ACTIVE_ROUND_STATE: "يجب أن تحتوي المباراة على جولة نشطة واحدة فقط لتخطيها",
    GAME_MODULE_VERSION_MISMATCH: "إصدار وحدة اللعبة لا يطابق إصدار المباراة المحفوظ",
    GAME_PUBLISHED_VERSION_INVALID: "لا توجد نسخة منشورة صالحة للعبة",
    REGISTERED_GAME_MODULE_VERSION_MISMATCH: "وحدة اللعبة المسجلة لا تتطابق مع النسخة المنشورة",
    ROOM_PARTICIPANT_IDENTITY_INVALID: "يجب أن تكون لكل مشارك في الغرفة هوية واحدة فقط",
    INVALID_MATCH_CONFIGURATION: "إعدادات المباراة يجب أن تكون كائن JSON صالحًا",
    ROUND_SKIP_REJECTED: "لا يمكن تخطي الجولة",
    INVALID_ROUND_SKIP_PROPOSAL: "أعادت وحدة اللعبة اقتراحًا غير صالح لتخطي الجولة",
    INVALID_ROUND_METADATA: "بيانات الجولة الوصفية غير صالحة",
    ROUND_LIFECYCLE_CHANGED: "تغيرت حالة الجولة أثناء محاولة تخطيها",
    MATCH_CHANGED_RETRY_COMMAND: "تغيرت المباراة بسبب عملية أخرى. أعد المحاولة باستخدام معرّف أمر جديد",
    OAUTH_PROVIDER_UNSUPPORTED: "موفّر OAuth غير مدعوم",
    OAUTH_AUTHORIZATION_INCOMPLETE: "لم تكتمل عملية التفويض عبر OAuth",
    OAUTH_STATE_MISSING: "بيانات التحقق من OAuth مفقودة",
    OAUTH_STATE_MISMATCH: "بيانات التحقق من OAuth غير متطابقة",
    OAUTH_STATE_VERIFICATION_FAILED: "فشل التحقق من بيانات OAuth",
    OAUTH_ACCOUNT_OWNER_MISSING: "مالك حساب OAuth غير محدد",
    OAUTH_SESSION_MISMATCH: "جلسة OAuth لا تطابق المستخدم الحالي",
    OAUTH_LOGIN_STATE_INVALID: "بيانات تسجيل الدخول عبر OAuth غير صالحة",
    OAUTH_PKCE_VERIFIER_MISSING: "بيانات التحقق PKCE الخاصة بـ Kick مفقودة",
    OAUTH_ACCESS_TOKEN_INVALID: "رمز الوصول الخاص بـ OAuth غير صالح",
    OAUTH_PROVIDER_NOT_CONFIGURED: "موفّر تسجيل الدخول الخارجي غير مُعدّ",
    OAUTH_STATE_INVALID: "بيانات التحقق من تسجيل الدخول الخارجي غير صالحة",
    OAUTH_STATE_EXPIRED_OR_INVALID: "انتهت صلاحية بيانات التحقق من تسجيل الدخول الخارجي أو أصبحت غير صالحة",
    OAUTH_TOKEN_EXCHANGE_FAILED: "فشل التحقق من رمز التفويض لدى موفّر الخدمة",
    OAUTH_TOKEN_RESPONSE_INVALID: "استجابة رمز الدخول من موفّر الخدمة غير صالحة",
    OAUTH_PROFILE_REQUEST_FAILED: "تعذّر جلب بيانات الحساب من موفّر الخدمة",
    OAUTH_PROFILE_INVALID: "بيانات الحساب المستلمة من موفّر الخدمة غير صالحة",
    OAUTH_USERNAME_GENERATION_FAILED: "تعذّر إنشاء اسم مستخدم فريد للحساب",
    OAUTH_IDENTITY_ALREADY_LINKED: "هذا الحساب الخارجي مرتبط بحسابك بالفعل",
    OAUTH_IDENTITY_LINKED_TO_ANOTHER_USER: "هذا الحساب الخارجي مرتبط بمستخدم آخر",
    OAUTH_IDENTITY_NOT_LINKED: "هذا الحساب الخارجي غير مرتبط بحسابك",
    OAUTH_LAST_SIGN_IN_METHOD: "لا يمكنك إزالة وسيلة تسجيل الدخول الأخيرة",
    EMAIL_ALREADY_REGISTERED: "البريد الإلكتروني مسجل بالفعل",
    USERNAME_ALREADY_TAKEN: "اسم المستخدم مستخدم بالفعل",
    EMAIL_OR_USERNAME_ALREADY_TAKEN: "البريد الإلكتروني أو اسم المستخدم مستخدم بالفعل",
    VERIFICATION_TOKEN_REQUIRED: "رمز التحقق مطلوب",
    INVALID_VERIFICATION_TOKEN: "رمز التحقق غير صالح",
    VERIFICATION_LINK_INVALID: "رابط التحقق غير صالح أو سبق استخدامه",
    VERIFICATION_LINK_EXPIRED: "انتهت صلاحية رابط التحقق",
    VERIFICATION_LINK_INVALID_OR_EXPIRED: "رابط التحقق غير صالح أو منتهي الصلاحية",
    INVALID_CREDENTIALS: "البريد الإلكتروني أو كلمة المرور غير صحيحة",
    EMAIL_NOT_VERIFIED: "يرجى التحقق من بريدك الإلكتروني قبل تسجيل الدخول",
    SESSION_INVALID_OR_EXPIRED: "الجلسة غير صالحة أو انتهت صلاحيتها",
    INVALID_RESET_TOKEN: "رمز إعادة تعيين كلمة المرور غير صالح",
    RESET_LINK_INVALID_OR_EXPIRED: "رابط إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية",
    RESET_LINK_INVALID_OR_USED: "رابط إعادة تعيين كلمة المرور غير صالح أو سبق استخدامه",
    ADMIN_ROUTE_PERMISSIONS_NOT_CONFIGURED: "لم يتم إعداد صلاحيات هذا المسار",
    AUTHENTICATED_USER_NOT_FOUND: "لم يتم العثور على المستخدم المصادق عليه",
    INSUFFICIENT_PERMISSIONS: "لا تملك الصلاحيات الكافية لتنفيذ هذا الإجراء",
    GAME_ID_REQUIRED: "معرّف اللعبة مطلوب",
    INVALID_MATCH_ORDER: "ترتيب المباريات غير صالح. القيم المسموح بها: newest, oldest",
    INVALID_MATCH_OUTCOME_FILTER: "مرشح نتيجة المباراة غير صالح",
    INVALID_STATISTICS_PERIOD: "فترة الإحصائيات غير صالحة. القيم المسموح بها: all, 7d, 30d, 90d",
    ADMIN_ACCESS_VERIFIED: "تم التحقق من صلاحية الوصول إلى لوحة الإدارة.",
    VERIFICATION_REQUEST_PROCESSED: "إذا كان الحساب بحاجة إلى التحقق، فسيتم إرسال رسالة جديدة.",
    PASSWORD_RESET_REQUEST_PROCESSED: "إذا كان الحساب موجودًا ومؤهلًا، فسيتم إرسال رسالة إعادة تعيين كلمة المرور.",
  },
  en: {
    ACCOUNT_CREATED_CHECK_EMAIL: "Account created. Please check your email to verify your account.",
    GAME_SETTINGS_MUST_BE_OBJECT: "Game settings must be a JSON object.",
    GAME_CONFIGURATION_INVALID: "Game configuration is invalid.",
    ROUND_COMPLETION_REJECTED: "Round cannot be completed.",
    GAME_START_REJECTED: "Game cannot be started.",
    ROUND_START_REJECTED: "Round cannot be started.",
    EMAIL_VERIFIED_SUCCESSFULLY: "Email verified successfully",
    VERIFICATION_EMAIL_RESENT: "A new verification email has been sent.",
    PASSWORD_RESET_SUCCESSFULLY: "Password has been reset successfully",
    ROOM_LEFT_SUCCESSFULLY: "You have left the room",
    PLAYER_KICKED_FROM_ROOM_SUCCESSFULLY: "The player has been removed from the room",
    PRIMARY_OWNER_ACCESS_REQUIRED: "Active primary owner access is required",
    PLATFORM_OWNER_MEMBERSHIP_REQUIRED: "An active platform owner membership is required",
    OWNERSHIP_PASSWORD_LOCKED: "Password verification is locked for 30 minutes",
    OWNERSHIP_PASSWORD_INVALID: "Invalid password",
    OWNERSHIP_NOT_INITIALIZED: "Platform ownership is not initialized",
    OWNERSHIP_TARGET_USER_NOT_SPECIFIED: "Target user was not specified",
    OWNERSHIP_TARGET_OWNER_NOT_SPECIFIED: "Target owner was not specified",
    OWNERSHIP_OWNER_NOT_SPECIFIED: "Owner was not specified",
    OWNERSHIP_REASON_TOO_SHORT: "A reason of at least 10 characters is required",
    OWNER_SELF_APPOINTMENT_FORBIDDEN: "Primary owner cannot appoint themselves",
    OWNERSHIP_PROCESS_ACTIVE: "This operation is unavailable while an ownership process is active",
    OWNERSHIP_TARGET_USER_NOT_FOUND: "Target user was not found",
    OWNER_ALREADY_ACTIVE: "User is already an active platform owner",
    OWNER_MEMBERSHIP_SUSPENDED: "User has a suspended ownership membership and cannot be appointed again",
    OWNER_MEMBERSHIP_NOT_FOUND: "Owner membership was not found",
    OWNER_SELF_REMOVAL_FORBIDDEN: "Primary owner cannot remove themselves",
    PRIMARY_OWNER_REMOVAL_REQUIRES_TRANSFER: "Primary owner removal requires the ownership transfer process",
    OWNER_MEMBERSHIP_NOT_ACTIVE: "Only active owner memberships can be removed or suspended",
    BACKUP_OWNER_REFERENCE_INCONSISTENT: "Backup owner reference is inconsistent",
    PRIMARY_OWNER_SUSPENSION_FORBIDDEN: "Primary owner cannot be suspended",
    OWNER_MEMBERSHIP_TYPE_UNSUPPORTED: "Unsupported owner membership type",
    PRIMARY_OWNER_RESTORATION_FORBIDDEN: "Primary owner restoration is not permitted",
    OWNER_MEMBERSHIP_NOT_SUSPENDED: "Only suspended owner memberships can be restored",
    BACKUP_OWNER_CANNOT_BE_PRIMARY: "Primary owner cannot be the backup owner",
    BACKUP_OWNER_TARGET_INVALID: "Target must be an active regular platform owner",
    BACKUP_OWNER_ALREADY_ASSIGNED: "This owner is already the backup owner",
    BACKUP_OWNER_STATE_INCONSISTENT: "Current backup owner state is inconsistent",
    OWNERSHIP_TRANSFER_ALREADY_ACTIVE: "Another ownership process is already active",
    OWNERSHIP_TRANSFER_TARGET_INVALID: "Target must be a different active regular platform owner",
    OWNERSHIP_TRANSFER_NOT_ACTIVE: "No active voluntary transfer exists",
    OWNERSHIP_TRANSFER_NOT_CANCELLABLE: "The active transfer cannot be cancelled",
    OWNERSHIP_TRANSFER_NOT_PENDING: "The transfer is no longer pending",
    EMAIL_ALREADY_REGISTERED: "Email is already registered",
    USERNAME_ALREADY_TAKEN: "Username is already taken",
    EMAIL_OR_USERNAME_ALREADY_TAKEN: "Email or username is already taken",
    VERIFICATION_TOKEN_REQUIRED: "Verification token is required",
    INVALID_VERIFICATION_TOKEN: "Invalid verification token",
    VERIFICATION_LINK_INVALID: "Invalid or already used verification link",
    VERIFICATION_LINK_EXPIRED: "Verification link has expired",
    VERIFICATION_LINK_INVALID_OR_EXPIRED: "Verification link is invalid or expired",
    INVALID_CREDENTIALS: "Invalid email or password",
    EMAIL_NOT_VERIFIED: "Please verify your email before logging in",
    SESSION_INVALID_OR_EXPIRED: "Session is invalid or expired",
    INVALID_RESET_TOKEN: "Invalid reset token",
    RESET_LINK_INVALID_OR_EXPIRED: "Invalid or expired reset link",
    RESET_LINK_INVALID_OR_USED: "Reset link is invalid or already used",
    IDEMPOTENCY_KEY_HEADER_COUNT_INVALID: "Exactly one Idempotency-Key header is required",
    IDEMPOTENCY_KEY_HEADER_INVALID: "A valid Idempotency-Key header is required",
    IDEMPOTENCY_KEY_EMPTY: "Idempotency-Key cannot be empty",
    IDEMPOTENCY_KEY_TOO_LONG: "Idempotency-Key must not exceed 128 characters",
    GUEST_SESSION_NOT_FOUND: "Guest session not found",
    GUEST_SESSION_INVALID_OR_EXPIRED: "Guest session expired or invalid",
    PLAYER_SESSION_NOT_FOUND_OR_EXPIRED: "Player session not found or expired",
    SESSION_NOT_FOUND: "Session not found",
    ADMIN_ROUTE_PERMISSIONS_NOT_CONFIGURED: "No permissions are configured for this route",
    AUTHENTICATED_USER_NOT_FOUND: "Authenticated user was not found",
    INSUFFICIENT_PERMISSIONS: "You do not have sufficient permissions",
    USER_NOT_FOUND: "User not found",
    INVALID_IMAGE_TYPE: "Only JPG, PNG, WEBP and GIF images are allowed",
    IMAGE_REQUIRED: "Please select an image",
    INVALID_IMAGE_PURPOSE: "Invalid image type",
    INVALID_PLAYER_IDENTITY: "Invalid player identity",
    INVALID_ACCOUNT_IDENTITY: "Invalid account identity",
    INVALID_GUEST_IDENTITY: "Invalid guest identity",
    UNSUPPORTED_PLAYER_IDENTITY_TYPE: "Unsupported player identity type",
    MATCH_AND_ROUND_IDS_REQUIRED: "Match ID and round ID are required",
    MATCH_NOT_FOUND: "Match not found",
    ROOM_NOT_FOUND: "Room not found",
    ROOM_MEMBERSHIP_REQUIRED: "You must be a member of this room",
    ROOM_HOST_PERMISSION_REQUIRED: "This permission is available to the room host only",
    ROOM_SELF_KICK_FORBIDDEN: "You cannot kick yourself",
    ROOM_PLAYER_NOT_FOUND: "Player not found in the room",
    ROOM_READY_CHANGE_NOT_ALLOWED: "Readiness cannot be changed right now",
    GAME_NOT_FOUND_OR_DISABLED: "Game not found or disabled",
    ROOM_PLAYER_COUNT_INVALID: "Player count must be between 2 and 12",
    ROOM_NOT_ACCEPTING_PLAYERS: "Room is not accepting players right now",
    ROOM_FULL: "Room is full",
    ROOM_CODE_REQUIRED: "Room code is required",
    TIMER_DURATION_INVALID: "Timer duration must be a positive safe integer no greater than 30 days",
    TIMER_OPERATIONS_REQUIRE_ACTIVE_MATCH: "Timer operations are only allowed while the match is active",
    TIMER_NOT_FOUND: "Timer not found",
    TIMER_NOT_CANCELLABLE: "Only scheduled, running, or paused timers can be cancelled",
    PAUSED_TIMER_NO_REMAINING_TIME: "The paused timer has no remaining time",
    EXPIRED_TIMER_CANNOT_EXTEND: "An expired timer cannot be extended",
    TIMER_NOT_EXTENDABLE: "Only running or paused timers can be extended",
    TIMER_NOT_PAUSED_WITH_REMAINING_TIME: "Only a paused timer with remaining time can be resumed",
    TIMER_ALREADY_EXPIRED_CANNOT_PAUSE: "The timer has expired and cannot be paused",
    TIMER_NOT_RUNNING: "Only a running timer can be paused",
    INVALID_TIMER_CANCELLATION_TIMESTAMP: "Invalid timer cancellation timestamp",
    ACTIVE_RECONNECT_TIMER_EXISTS: "An active reconnect timer already exists for this participant",
    TIMER_PARTICIPANT_NOT_IN_MATCH: "The selected participant does not belong to this match",
    ROUND_TIMER_REQUIRES_ACTIVE_ROUND: "A round timer can only start for an in-progress round",
    TIMER_ROUND_NOT_IN_MATCH: "The selected round does not belong to this match",
    ROUND_TIMER_REQUIRES_ROUND_ID: "A round timer requires a round ID",
    UNSUPPORTED_TIMER_TYPE: "Unsupported timer type",
    ROUND_PLACEMENTS_DENSE_RANKING_REQUIRED: "Round placements must use dense ranking starting at 1",
    ROUND_PLACEMENT_INVALID: "Round placement must be null or a positive 32-bit integer",
    ROUND_RESULT_PARTICIPANT_INVALID: "Round results contain an unknown or duplicated participant",
    ROUND_RESULT_PARTICIPANT_NOT_FOUND: "The round result participant was not found",
    ROUND_PARTICIPANTS_INVALID: "Match participants contain invalid or duplicated data",
    ROUND_RESULT_CONTEXT_INVALID: "The match, round, or completion timestamp is invalid",
    ROUND_RESULT_PROPOSAL_INVALID: "The round result proposal or round state is invalid",
    ROUND_DURATION_INVALID: "The game module returned an invalid round duration",
    ROUND_START_PROPOSAL_INVALID: "The game module returned an invalid round proposal",
    PREVIOUS_ROUNDS_NOT_COMPLETED: "All previous rounds must be completed or skipped",
    ROUND_ALREADY_IN_PROGRESS: "A round is already in progress",
    MATCH_ROUND_NUMBERING_GAP: "Match rounds contain a numbering gap",
    ONLY_ROOM_HOST_CAN_START_ROUND: "Only the room host can start a round",
    MATCH_NOT_IN_PROGRESS_FOR_ROUND_START: "The match must be in progress to start a round",
    ROUND_COMPLETION_PROPOSAL_INVALID: "The game module returned an invalid round completion proposal",
    ROUND_NOT_IN_PROGRESS_FOR_COMPLETION: "Only an IN_PROGRESS round can be completed",
    MATCH_ACTIVE_ROUND_COUNT_INVALID: "The match must have exactly one active round to complete",
    ONLY_ROOM_HOST_CAN_COMPLETE_ROUND: "Only the room host can complete a round",
    MATCH_NOT_IN_PROGRESS_FOR_ROUND_COMPLETION: "The match must be in progress to complete a round",
    ONLY_ROOM_HOST_CAN_CANCEL_MATCH: "Only the room host can cancel this match",
    SYSTEM_CANCELLATION_REQUIRES_IN_PROGRESS: "System cancellation requires an IN_PROGRESS match",
    MATCH_CANNOT_BE_CANCELLED: "The match cannot be cancelled in its current state",
    ONLY_ROOM_HOST_CAN_ABANDON_MATCH: "Only the room host can abandon this match",
    MATCH_PLAYER_IDENTITY_REQUIRED: "A player identity is required",
    SYSTEM_ABANDONMENT_REQUIRES_IN_PROGRESS: "System abandonment requires an IN_PROGRESS match",
    MATCH_CANNOT_BE_ABANDONED: "The match cannot be abandoned in its current state",
    MATCH_TERMINATION_REASON_INVALID: "The match termination reason must contain between 1 and 200 characters",
    MATCH_CONFIGURATION_INVALID: "Match configuration must be a JSON object",
    GAME_INITIAL_STATE_INVALID: "The game module returned an invalid initial state",
    GAME_INITIAL_STATE_NOT_JSON_COMPATIBLE: "The game module must return a JSON-compatible initial state",
    GAME_MODULE_DISABLED: "The game's module is disabled",
    MATCH_NOT_IN_PROGRESS_FOR_COMPLETION: "Only an IN_PROGRESS match can be completed",
    COMMAND_ID_REQUIRED: "Command ID is required",
    MATCH_PLACEMENTS_DENSE_RANKING_REQUIRED: "Placements must use dense ranking starting at 1",
    MATCH_RESULTS_PARTICIPANTS_MISSING: "Results are missing one or more match participants",
    MATCH_RESULT_PARTICIPANT_DUPLICATED: "Results contain an unknown or duplicated participant",
    MATCH_RESULT_PARTICIPANT_INVALID: "Every result must reference a valid participant",
    MATCH_RESULTS_COUNT_INVALID: "Game results must contain exactly one result for every match participant",
    MATCH_PARTICIPANT_PLACEMENT_INVALID: "Every placement must be a positive 32-bit integer",
    MATCH_PARTICIPANT_SCORE_INVALID: "Every participant score must be a valid 32-bit integer",
    ALL_MATCH_PARTICIPANTS_MUST_BE_ACTIVE: "All match participants must be active",
    ONLY_ROOM_HOST_CAN_START_MATCH: "Only the room host can start this match",
    MATCH_NOT_CREATED: "Only a CREATED match can be started",
    MATCH_ID_REQUIRED: "Match ID is required",
    PARTICIPANT_ID_REQUIRED: "Participant ID is required",
    PARTICIPANT_NOT_IN_MATCH: "The participant does not belong to this match",
    CANNOT_CHANGE_OTHER_PARTICIPANT_CONNECTION: "Players can only change their own connection state",
    PARTICIPANT_NOT_ACTIVE: "The participant is not currently active",
    PARTICIPANT_NOT_DISCONNECTED: "The participant is not currently disconnected",
    RECONNECT_GRACE_PERIOD_EXPIRED: "The participant reconnect grace period has expired",
    MATCH_NOT_IN_PROGRESS_FOR_CONNECTION: "Participant connection can only change during an active match",
    ROOM_ALREADY_HAS_ACTIVE_MATCH: "This room already has an active match",
    ROOM_PARTICIPANT_COUNT_EXCEEDS_CAPACITY: "Participant count exceeds room capacity",
    PARTICIPANT_COUNT_GAME_REQUIREMENTS: "Participant count does not match game requirements",
    ALL_PARTICIPANTS_MUST_BE_READY: "All participants must be ready",
    MATCH_REQUIRES_PARTICIPANTS: "A match requires participants",
    GAME_DISABLED: "Game is disabled",
    ONLY_ROOM_HOST_CAN_CREATE_MATCH: "Only the current room host can create a match",
    ROOM_NOT_AVAILABLE_FOR_MATCH_CREATION: "Room is not available for match creation",
    ROOM_ACTIVE_MATCH_NOT_FOUND: "No active match exists for this room",
    ROOM_MULTIPLE_ACTIVE_MATCHES: "Multiple active matches exist for this room",
    MATCH_HAS_NO_ROOM: "Match has no associated room",
    MATCH_ROOM_CHANGED: "The match room changed while the operation was running",
    MATCH_NOT_IN_PROGRESS: "Only an in-progress match can skip a round",
    ONLY_HOST_CAN_SKIP_ROUND: "Only the room host can skip a round",
    ROUND_NOT_FOUND: "Round not found in this match",
    INVALID_ACTIVE_ROUND_STATE: "The match must have exactly one active round to skip",
    GAME_MODULE_VERSION_MISMATCH: "Game module version does not match the match snapshot",
    GAME_PUBLISHED_VERSION_INVALID: "The game has no valid published version",
    REGISTERED_GAME_MODULE_VERSION_MISMATCH: "Registered game module does not match the published version",
    ROOM_PARTICIPANT_IDENTITY_INVALID: "A room participant must have exactly one identity",
    INVALID_MATCH_CONFIGURATION: "Match configuration must be a valid JSON object",
    ROUND_SKIP_REJECTED: "The round cannot be skipped",
    INVALID_ROUND_SKIP_PROPOSAL: "Game module returned an invalid round skip proposal",
    INVALID_ROUND_METADATA: "Invalid round metadata",
    ROUND_LIFECYCLE_CHANGED: "Round lifecycle changed while skipping the round",
    MATCH_CHANGED_RETRY_COMMAND: "The match was changed by another operation. Retry with a new command ID",
    OAUTH_PROVIDER_UNSUPPORTED: "Unsupported OAuth provider",
    OAUTH_AUTHORIZATION_INCOMPLETE: "OAuth authorization was not completed",
    OAUTH_STATE_MISSING: "OAuth state is missing",
    OAUTH_STATE_MISMATCH: "OAuth state mismatch",
    OAUTH_STATE_VERIFICATION_FAILED: "OAuth state verification failed",
    OAUTH_ACCOUNT_OWNER_MISSING: "OAuth account owner is missing",
    OAUTH_SESSION_MISMATCH: "OAuth session does not match",
    OAUTH_LOGIN_STATE_INVALID: "Invalid login state",
    OAUTH_PKCE_VERIFIER_MISSING: "Kick PKCE verifier is missing",
    OAUTH_ACCESS_TOKEN_INVALID: "OAuth access token is invalid",
    OAUTH_PROVIDER_NOT_CONFIGURED: "This external sign-in provider is not configured",
    OAUTH_STATE_INVALID: "External sign-in verification data is invalid",
    OAUTH_STATE_EXPIRED_OR_INVALID: "External sign-in verification data has expired or is invalid",
    OAUTH_TOKEN_EXCHANGE_FAILED: "The authorization code could not be exchanged with the provider",
    OAUTH_TOKEN_RESPONSE_INVALID: "The sign-in token response from the provider is invalid",
    OAUTH_PROFILE_REQUEST_FAILED: "Unable to retrieve account details from the provider",
    OAUTH_PROFILE_INVALID: "The account details returned by the provider are invalid",
    OAUTH_USERNAME_GENERATION_FAILED: "Unable to generate a unique username for this account",
    OAUTH_IDENTITY_ALREADY_LINKED: "This external account is already linked to your account",
    OAUTH_IDENTITY_LINKED_TO_ANOTHER_USER: "This external account is linked to another user",
    OAUTH_IDENTITY_NOT_LINKED: "This external account is not linked to your account",
    OAUTH_LAST_SIGN_IN_METHOD: "You cannot remove your last sign-in method",
    GAME_ID_REQUIRED: "Game ID is required",
    INVALID_MATCH_ORDER: "Invalid match order. Allowed values: newest, oldest",
    INVALID_MATCH_OUTCOME_FILTER: "Invalid match outcome filter",
    INVALID_STATISTICS_PERIOD: "Invalid statistics period. Allowed values: all, 7d, 30d, 90d",
    ADMIN_ACCESS_VERIFIED: "Admin access verified.",
    VERIFICATION_REQUEST_PROCESSED: "If the account needs verification, a new email will be sent.",
    PASSWORD_RESET_REQUEST_PROCESSED: "If the account exists and is eligible, a password reset email will be sent.",
  },
} as const;

export type ApiMessageKey = keyof typeof apiMessages.en;

export function isApiMessageKey(value: string): value is ApiMessageKey {
  return Object.prototype.hasOwnProperty.call(apiMessages.en, value);
}

export function translateApiMessage(
  key: ApiMessageKey,
  locale: ApiLocale,
): string {
  const localized = apiMessages[locale] as Partial<Record<ApiMessageKey, string>>;
  const fallback = apiMessages.en as Record<ApiMessageKey, string>;
  return localized[key] ?? fallback[key];
}
