# TTVmmusab1 Gaming Hub — Game Engine Guide

> مرجع هندسي رسمي للمطورين الذين سيضيفون ألعابًا إلى TTVmmusab1 Gaming Hub.
>
> يعتمد هذا الدليل على مراجعة مصدر `apps/api/src/games` والعقود والخدمات واختبارات التحقق المتاحة حتى 15 ديسمبر 2026.
>
> **حالة التنفيذ:** المحرك الأساسي مكتمل وفق مرحلة المشروع الحالية، لكن لا توجد ألعاب فعلية مطبقة أو مسجلة حتى تاريخ إعداد هذا الدليل.

---

## 1. مقدمة المحرك ونطاقه

Game Engine هو طبقة Backend مشتركة تدير دورة حياة المباريات والجولات والمشاركين والمؤقتات والنتائج والأحداث.

هدفه أن تكون قواعد دورة حياة المباراة وتنفيذها موحدة بين جميع الألعاب، بحيث لا يحتاج مطور كل لعبة إلى إعادة بناء أنظمة مثل:

- إنشاء المباراة وبدءها وإنهاؤها.
- إدارة المشاركين وحالات اتصالهم.
- إدارة الجولات وانتقالاتها.
- إنشاء المؤقتات ومتابعة انتهائها.
- حفظ حالة المباراة ونتائجها.
- تنفيذ الأوامر بصورة آمنة عند تكرار الطلبات.
- نشر الأحداث ومعالجة إعادة المحاولة.
- إدارة معاملات قاعدة البيانات والتزامن.

### ما هو المحرك وما ليس هو؟

هذا المحرك هو **Backend Game Lifecycle and Match Orchestration Engine**.

ليس محرك رسوم أو فيزياء أو عرض ثلاثي الأبعاد، ولا يحل محل Unity أو Unreal Engine أو محركات العرض في المتصفح.

| المجال | المسؤول |
|---|---|
| قواعد اللعبة | GameModule |
| حالة اللعبة الخاصة | GameModule، ويحفظ المحرك التحديثات |
| التحقق من صحة أفعال اللعبة | GameModule |
| دورة حياة المباراة والجولات | Game Engine |
| المعاملات والحفظ | Game Engine |
| المؤقتات وجدولتها | Game Engine |
| Idempotency للأوامر | Game Engine |
| Outbox ومعالجة الأحداث | Game Engine |
| واجهة اللعب والرسوم والصوت | واجهة اللعبة أو نظام العرض |
| الغرف وانتظار اللاعبين | Rooms |
| واجهات الإدارة | Admin UI |

الفكرة الأساسية: اللعبة تصف قواعدها وحالتها، والمحرك يتولى تشغيل دورة المباراة بصورة موحدة وآمنة.

---

## 2. المعمارية وحدود المسؤوليات

تتكون المنظومة من ثلاثة أجزاء رئيسية:

### 2.1 Rooms

مسؤولة عن الغرف قبل المباراة، ومن مسؤولياتها:

- إنشاء الغرفة وربطها باللعبة.
- إدارة المضيف واللاعبين داخل الغرفة.
- الانضمام والمغادرة والطرد.
- جاهزية اللاعبين.
- إدارة حالة الغرفة.
- تفويض عمليات بدء الجولات وإكمالها وتخطيها إلى خدمات المحرك.

الغرفة ليست المباراة نفسها.

### 2.2 Game Engine

يمتلك دورة حياة المباراة بعد إنشائها، ويشمل:

- التحقق من صلاحية الانتقالات.
- إدارة Match وMatchRound وMatchParticipant.
- استدعاء GameModule في نقاط التكامل المحددة.
- حفظ gameState والنتائج.
- إدارة المؤقتات والأحداث.
- حماية العمليات من التكرار والتزامن.
- تنفيذ المعاملات.

### 2.3 GameModule

هو تنفيذ خاص بلعبة واحدة وإصدار محدد.

يقدم للمحرك:

- تعريف اللعبة وإصدارها.
- قواعد التحقق من الإعدادات.
- التحقق من إمكانية بدء المباراة.
- إنشاء الحالة الأولية للعبة.
- التحقق من بدء الجولة وإكمالها وتخطيها.
- اقتراح تحديث حالة اللعبة ونتائجها.
- التعامل مع انقطاع اللاعب وعودته.
- التعامل مع انتهاء المؤقت.
- اقتراح النتائج النهائية.

لا يمتلك GameModule صلاحية إدارة دورة حياة المحرك أو الكتابة المباشرة إلى قاعدة البيانات.

### 2.4 قاعدة الفصل الأساسية

| GameModule يملك | Game Engine يملك |
|---|---|
| قواعد اللعبة | قواعد دورة المباراة |
| gameState ومعناها | حفظ gameState |
| التحقق من أفعال اللعبة | التحقق من انتقالات Match وRound |
| اقتراح نتائج الجولة | التحقق من نتائج الجولة وحفظها |
| اقتراح النتائج النهائية | التحقق من النتائج النهائية وحفظها |
| استجابة اللعبة للأحداث | إنشاء الأحداث ومعالجتها |
| منطق انتهاء مؤقت خاص باللعبة | جدولة المؤقت وتسجيل انتهائه |

لا تنقل مسؤولية من العمود الثاني إلى GameModule لمجرد تسهيل تنفيذ لعبة معينة.

---

## 3. قاموس المصطلحات والبيانات

### 3.1 Room

غرفة تجمع اللاعبين قبل المباراة، وتدير الجاهزية والمضيف والانضمام والمغادرة.

### 3.2 Match

مباراة واحدة مرتبطة بلعبة وإصدار محدد وغرفة.

تحتفظ المباراة بهوية اللعبة وإصدارها وإعداداتها ونسخة الإعدادات وحالتها وحالة اللعبة الخاصة.

الحالات:

- CREATED
- IN_PROGRESS
- COMPLETED
- CANCELLED
- ABANDONED

### 3.3 Round

جولة ضمن Match.

الحالات:

- PENDING
- IN_PROGRESS
- COMPLETED
- SKIPPED

ترقيم الجولات يبدأ من 1، ويجب أن يكون متسلسلًا.

### 3.4 Participant

لاعب مشارك في المباراة، وقد يكون:

- ACCOUNT
- GUEST

حالات المشارك:

- ACTIVE
- COMPLETED
- WITHDRAWN
- DISCONNECTED
- CANCELLED

### 3.5 Timer

مؤقت مرتبط بالمباراة، ويمكن ربطه بجولة أو مشارك بحسب نوعه.

الأنواع:

- MATCH_TIMER
- ROUND_TIMER
- PLAYER_TIMER
- RECONNECT_TIMER
- CUSTOM_TIMER

حالات المؤقت:

- SCHEDULED
- RUNNING
- PAUSED
- COMPLETED
- CANCELLED

### 3.6 GameRound مقابل MatchRound

هناك نموذجان مختلفان في قاعدة البيانات:

- `GameRound`: جولات مرتبطة بالغرفة `GameRoom`.
- `MatchRound`: جولات المباراة الفعلية المرتبطة بـ`GameMatch`.

لا تخلط بينهما عند تطوير GameModule أو خدمات المباراة.

### 3.7 أسماء نماذج قاعدة البيانات

الأسماء الصحيحة التي يستخدمها النظام تشمل:

- `Game`
- `GameVersion`
- `GameRoom`
- `RoomPlayer`
- `GameRound`
- `GameMatch`
- `MatchParticipant`
- `MatchRound`
- `MatchRoundResult`
- `OutboxEvent`
- `ProcessedCommand`
- `ProcessedEvent`
- `MatchTimer`
- `MatchTimerEvent`

لا تفترض وجود نموذج باسم `GameRoomPlayer` أو `Outbox`؛ الأسماء الفعلية مختلفة.

---

## 4. خدمات المحرك ومسؤولياتها

المجلد المرجعي:
`apps/api/src/games/engine`

### 4.1 خدمات دورة المباراة

| الخدمة | المسؤولية |
|---|---|
| MatchCreationService | إنشاء المباراة من غرفة مؤهلة |
| StartMatchService | التحقق من صلاحية البدء وإنشاء الحالة الأولية |
| CompleteMatchService | طلب النتائج النهائية والتحقق منها وإكمال المباراة |
| CancelMatchService | إلغاء المباراة |
| AbandonMatchService | التخلي عن المباراة وإنهاؤها بحالة ABANDONED |

### 4.2 خدمات دورة الجولة والنتائج

| الخدمة | المسؤولية |
|---|---|
| StartRoundService | بدء الجولة التالية وإنشاء حالتها الأولية |
| CompleteRoundService | طلب إكمال الجولة وحفظ نتائجها |
| SkipRoundService | تخطي الجولة وفق قواعد اللعبة |
| RoundResultService | التحقق من نتائج الجولة وحفظها وتحديث النتائج التراكمية |

### 4.3 خدمات المشاركين

| الخدمة | المسؤولية |
|---|---|
| ParticipantConnectionService | إدارة الانقطاع وإعادة الاتصال واستدعاء GameModule |

### 4.4 خدمات المؤقتات

| الخدمة | المسؤولية |
|---|---|
| TimerService | بدء المؤقتات وإيقافها واستئنافها وتمديدها وإلغاؤها |
| TimerSchedulerService | البحث الدوري عن المؤقتات المستحقة وإنشاء TIMER_EXPIRED |
| MatchTimerLifecycleService | إلغاء المؤقتات النشطة عند انتهاء المباراة |

### 4.5 خدمات الأوامر

| الخدمة | المسؤولية |
|---|---|
| EngineCommandService | توحيد تنفيذ الأوامر وحساب طلب Idempotency |
| CommandHashService | إنشاء SHA-256 hash ثابت لمحتوى الأمر والسياق |
| ProcessedCommandService | تسجيل الأمر وحجزه واسترداده ومنع تنفيذه المكرر |

### 4.6 خدمات الأحداث

| الخدمة | المسؤولية |
|---|---|
| OutboxService | إنشاء الأحداث وحجزها وإعادة محاولتها وتأكيد معالجتها |
| OutboxDispatcherService | توزيع الأحداث على المعالجات المناسبة |
| OutboxSchedulerService | تشغيل التوزيع الدوري |
| EventProcessingService | إدارة حجز معالجة الحدث ومحاولاته وملكية المعالجة |
| EventHandlerRegistry | تسجيل معالجات الأحداث وفهرستها |
| TimerExpiredEventHandler | معالجة حدث انتهاء المؤقت وتنفيذ أثره على المباراة |

### 4.7 خدمات بناء السياق والتسجيل

| الخدمة | المسؤولية |
|---|---|
| GameModuleContextFactory | تحويل بيانات المباراة إلى سياق GameModule للقراءة |
| GameModuleRegistry | تسجيل وحدات الألعاب والبحث عنها حسب المفتاح والإصدار |

### 4.8 نقطة مهمة

هذه الخدمات جزء من المحرك المشترك. لا تنشئ نسخة خاصة منها داخل كل لعبة.

إذا احتاجت لعبة إلى قاعدة جديدة، فحدد أولًا هل هي قاعدة خاصة باللعبة أم وظيفة مشتركة يجب أن تبقى في المحرك.

---

## 5. دورة حياة المباراة

### 5.1 إنشاء المباراة

المسار: `MatchCreationService.createFromRoom`

يتحقق المحرك من:

1. وجود الغرفة وحالتها LOBBY.
2. أن المنفذ هو المضيف.
3. أن اللعبة مفعلة.
4. وجود مشاركين وأنهم جميعًا جاهزون.
5. وجود إصدار منشور حالي مرتبط باللعبة.
6. وجود GameModule مطابق للمفتاح والإصدار وconfigVersion.
7. تطابق إعدادات اللعبة مع عقد الإعدادات.
8. توافق عدد المشاركين مع حدود اللعبة والغرفة.
9. عدم وجود مباراة نشطة سابقة للغرفة.
10. صحة هوية كل مشارك، سواء ACCOUNT أو GUEST.

ثم ينشئ المحرك:

- GameMatch بحالة CREATED.
- Snapshot لإصدار اللعبة وإصدار الإعدادات.
- MatchParticipants.
- حدث MATCH_CREATED داخل Outbox.
- سجل الأمر ضمن ProcessedCommand.

إصدار اللعبة محفوظ في المباراة؛ لا تعتمد على currentVersion لاحقًا بدلًا من الإصدار المثبت في المباراة.

### 5.2 بدء المباراة

المسار: `StartMatchService.start`

يتحقق المحرك من:

- حالة المباراة CREATED.
- المضيف هو من بدأ المباراة.
- وجود الغرفة واستقرار ارتباطها بالمباراة.
- أن جميع المشاركين ACTIVE.
- أن إصدار GameModule مطابق للـsnapshot.
- صلاحية إعدادات اللعبة.

ثم يستدعي:

1. `validateStart(context)`
2. `createInitialState(context)`

المحرك هو الذي يحفظ الحالة الأولية، وينقل المباراة إلى IN_PROGRESS، ويزيد aggregateVersion، وينشئ MATCH_STARTED.

### 5.3 بدء الجولة

المسار: `StartRoundService.start`

يتحقق المحرك من:

- أن المباراة IN_PROGRESS.
- أن المنفذ هو المضيف.
- عدم وجود جولة نشطة أخرى.
- أن الجولات السابقة مكتملة أو متخطاة.
- أن رقم الجولة الجديدة متسلسل.
- تطابق إصدار GameModule وإعداداته.

ثم يستدعي:

1. `validateRoundStart(context, roundNumber)`
2. `createRoundInitialState(context, roundNumber)`

يتحقق المحرك من وجود gameState صالح، ومن أن durationMs الاختياري عدد صحيح آمن بين 1ms و30 يومًا.

ثم يحفظ gameState وينشئ MatchRound بحالة IN_PROGRESS.

إذا أعادت اللعبة durationMs، ينشئ المحرك ROUND_TIMER ويربط نهاية الجولة بالمؤقت.

### 5.4 إكمال الجولة

المسار: `CompleteRoundService.complete`

يتحقق المحرك من أن:

- المباراة IN_PROGRESS.
- الجولة تابعة للمباراة.
- الجولة هي الجولة النشطة الوحيدة.
- المنفذ هو المضيف.
- إصدار GameModule متوافق.

ثم يستدعي:

1. `validateRoundCompletion(context, roundId)`
2. `completeRound(context, roundId)`

يجب أن يعيد GameModule gameState وroundResult.

المحرك يمرر النتائج إلى `RoundResultService` للتحقق والحفظ، ويحدث حالة الجولة إلى COMPLETED، ويلغي مؤقتاتها، ويحفظ gameState الجديد، وينشئ ROUND_ENDED.

### 5.5 تخطي الجولة

المسار: `SkipRoundService.skip`

يستدعي المحرك:

1. `validateRoundSkip(context, roundId)`
2. `handleRoundSkip(context, roundId)`

ثم يتحقق من gameState، ويحدث حالة الجولة إلى SKIPPED، ويلغي مؤقتات الجولة، ويحفظ الحالة الجديدة وينشئ ROUND_SKIPPED.

لا تتجاوز قواعد اللعبة أو صلاحيات المضيف.

### 5.6 إكمال المباراة

المسار: `CompleteMatchService.complete`

يستدعي المحرك `getFinalResults(context)` للحصول على اقتراح النتائج النهائية.

بعد ذلك يتحقق من النتائج ويحسب outcome ويحفظ بيانات المشاركين وملخص المباراة، ويلغي المؤقتات النشطة، وينقل المباراة إلى COMPLETED، وينشئ MATCH_COMPLETED.

### 5.7 الإلغاء والتخلي

- `CancelMatchService` ينقل المباراة إلى CANCELLED.
- `AbandonMatchService` ينقل المباراة إلى ABANDONED.

كلاهما يلغي المؤقتات النشطة ويحدث حالات المشاركين ويكتب حدثًا مناسبًا إلى Outbox.

يمكن استدعاء الدوال الداخلية transactional helpers ضمن معاملة قائمة، مثل `cancelInTransaction` و`abandonInTransaction`.

---

## 6. نظام النتائج

### 6.1 نتائج الجولة

يعيد GameModule اقتراح RoundResult يتضمن:

- roundId
- participantId
- scoreDelta
- placement
- metadata الاختياري

المحرك يتحقق من:

- أن roundId يطابق الجولة النشطة.
- عدم وجود participantId مكرر.
- عدم وجود مشاركين غير معروفين.
- scoreDelta عدد صحيح ضمن مجال int32.
- placement إما null أو عدد صحيح موجب ضمن مجال int32.
- صحة الترتيب الكثيف للنتائج عند استخدام placement.
- أن مجموع scoreDelta والنتيجة السابقة لا يتجاوز مجال int32.

المحرك هو من يحسب isWinner ويحدث finalScore ويحفظ MatchRoundResult.

### 6.2 الترتيب الكثيف Dense Ranking

يجب أن يبدأ الترتيب من 1 دون فجوات.

مثال:

| اللاعب | Placement |
|---|---:|
| A | 1 |
| B | 1 |
| C | 2 |
| D | 3 |

هذا ترتيب كثيف صحيح.

### 6.3 النتائج النهائية

يعيد GameModule اقتراح النتائج، وليس نتيجة محفوظة.

المحرك يتحقق من:

- وجود نتيجة واحدة لكل مشارك.
- عدم وجود نتائج مكررة.
- عدم وجود مشاركين مجهولين أو ناقصين.
- score عدد صحيح ضمن مجال int32.
- placement عدد صحيح موجب وآمن.
- الترتيب الكثيف.
- metadata كائن JSON صالح عند توفيره.

المحرك يحسب outcome:

- مشارك واحد في المركز الأول: WIN.
- أكثر من مشارك في المركز الأول: DRAW للفائزين المتعادلين.
- البقية: LOSS.

**لا تجعل GameModule يقرر outcome النهائي بدلًا من المحرك.**

---

## 7. نظام المؤقتات والأحداث

### 7.1 أنواع المؤقتات

| النوع | الاستخدام |
|---|---|
| MATCH_TIMER | مؤقت المباراة |
| ROUND_TIMER | مؤقت الجولة |
| PLAYER_TIMER | مؤقت لاعب |
| RECONNECT_TIMER | مهلة إعادة الاتصال |
| CUSTOM_TIMER | مؤقت مخصص تدعمه اللعبة |

يجب أن يعلن Manifest الأنواع التي تدعمها اللعبة ضمن supportedTimers.

### 7.2 إنشاء المؤقت

يستخدم GameModule اقتراح مدة الجولة عند الحاجة، لكن إنشاء المؤقت وحفظه ملك للمحرك.

TimerService يتحقق من:

- أن المباراة IN_PROGRESS.
- أن النوع مدعوم في Manifest.
- أن المدة بين 1ms و30 يومًا.
- أن ROUND_TIMER مرتبط بجولة نشطة.
- أن PLAYER_TIMER وRECONNECT_TIMER مرتبطان بمشارك من المباراة.
- عدم وجود مؤقت إعادة اتصال نشط مكرر للمشارك.

تسجل تغييرات المؤقت في MatchTimerEvent.

### 7.3 المجدول

TimerSchedulerService يعمل دوريًا كل ثانية، ويقوم بـ:

1. العثور على المباريات النشطة التي لديها مؤقتات مستحقة.
2. حجز المباريات بالترتيب المناسب باستخدام `FOR UPDATE SKIP LOCKED`.
3. حجز المؤقتات المستحقة.
4. نقل المؤقت إلى COMPLETED.
5. تسجيل MatchTimerEvent.
6. إنشاء TIMER_EXPIRED داخل Outbox.

المجدول لا يستدعي GameModule مباشرة.

### 7.4 معالجة انتهاء المؤقت

TimerExpiredEventHandler:

1. يتحقق من صحة الحدث وحقوله.
2. يتحقق من ملكية EventProcessing claim.
3. يقفل المباراة.
4. يتحقق من أن المباراة ما زالت IN_PROGRESS.
5. يتحقق من أن المؤقت موجود ومكتمل ويطابق بيانات الحدث.
6. يسترجع GameModule الصحيح حسب إصدار المباراة.
7. يبني GameModuleContext.
8. ينفذ المسار الخاص بنوع المؤقت.
9. يحفظ التحديثات ويؤكد معالجة الحدث ضمن المعاملة.

بالنسبة لبقية أنواع المؤقتات، يستدعي `handleTimerExpiry(context, event)`.

### 7.5 مهلة إعادة الاتصال

يحدد Manifest:

- reconnectGracePeriodMs
- reconnectExpiryPolicy

السياسات:

| السياسة | المعنى |
|---|---|
| CONTINUE | استمرار المباراة وفق منطق اللعبة |
| FORFEIT | اعتبار اللاعب منسحبًا أو خاسرًا وفق قواعد اللعبة |
| CANCEL_MATCH | إلغاء المباراة |

عند الانقطاع:

- يتحقق المحرك من أن اللاعب ACTIVE.
- يستدعي `onParticipantDisconnected`.
- يحفظ حالة اللاعب DISCONNECTED.
- ينشئ RECONNECT_TIMER.
- ينشئ PARTICIPANT_DISCONNECTED.

عند إعادة الاتصال:

- يتحقق المحرك من أن اللاعب DISCONNECTED.
- يتحقق من أن المهلة لم تنتهِ.
- يستدعي `onParticipantReconnected`.
- يعيد اللاعب ACTIVE.
- يلغي مؤقتات إعادة الاتصال المناسبة.
- ينشئ PARTICIPANT_RECONNECTED.

عند انتهاء المهلة، ينفذ TimerExpiredEventHandler السياسة المحددة.

**اللعبة لا تنشئ مؤقت إعادة الاتصال بنفسها ولا تقرر ملكية انتهاء المهلة.**

---

## 8. الأوامر وIdempotency والمعاملات

### 8.1 EngineCommand

الأمر يحتوي على:

- commandId
- type
- matchId
- payload
- issuedAt

وسياق التنفيذ يحتوي على:

- actorUserId
- actorGuestId
- isSystemCommand

أنواع الأوامر معرفة في `EngineCommandType`، وتشمل إنشاء المباراة وبدءها وإلغاءها والتخلي عنها وإدارة المشاركين والجولات والمؤقتات وإرسال النتائج.

### 8.2 EngineCommandService

كل عملية أمر عامة تمر عبر EngineCommandService.

يحسب CommandHashService بصمة SHA-256 من التمثيل القياسي للأمر والسياق.

تتم مراعاة:

- ترتيب مفاتيح الكائنات لا يغير البصمة.
- ترتيب عناصر المصفوفات يبقى مؤثرًا.
- القيم غير الصالحة مثل undefined وNaN والكائنات غير المدعومة تُرفض.
- هوية الفاعل وسياق النظام يدخلان في البصمة.

### 8.3 ProcessedCommandService

الحالات:

- PROCESSING
- COMPLETED
- FAILED

يستخدم Claim Lease لمنع تنفيذ الأمر نفسه بالتوازي.

إذا تكرر commandId:

- يرفض الطلب إذا اختلفت البصمة أو نوع الأمر أو matchId.
- يعيد النتيجة السابقة عند اكتمال الأمر.
- يعيد الخطأ المحفوظ عند فشل نهائي.
- يرفض التنفيذ إذا كان الأمر قيد المعالجة وملكية الحجز لا تزال فعالة.
- يسمح باسترداد الحجز المنتهي وفق قواعد الخدمة.

تستخدم الخدمة PostgreSQL `clock_timestamp()` لإنشاء واسترداد claim lease.

لا تنشئ Idempotency خاصة داخل GameModule بدلًا من نظام المحرك.

### 8.4 المعاملات

المحرك مسؤول عن المعاملات وحفظ التغييرات.

القواعد:

- عمليات الانتقال المهمة تُنفذ ضمن معاملات قاعدة البيانات.
- تُستخدم أقفال الصفوف عند الحاجة، ومنها `FOR UPDATE`.
- تستخدم بعض التحديثات conditional update وaggregateVersion لحماية التزامن.
- تحفظ التغييرات ذات الصلة مع حدث Outbox في المعاملة المناسبة.
- لا يسمح لـGameModule بالكتابة المباشرة إلى Prisma أو قاعدة البيانات.

GameModule يستقبل سياقًا للقراءة ويعيد اقتراحات؛ المحرك يتحقق منها وينفذ الحفظ.

---

## 9. الأحداث وOutbox

### 9.1 MatchEventEnvelope

الحدث يحتوي على:

- eventId
- eventVersion
- aggregateVersion
- occurredAt
- matchId
- type
- payload

الفرق بين الإصدارين:

- `eventVersion`: إصدار مخطط الحدث.
- `aggregateVersion`: إصدار حالة المباراة المرتبط بالحدث.

### 9.2 أنواع الأحداث

تشمل:

- MATCH_CREATED
- MATCH_STARTED
- MATCH_COMPLETED
- MATCH_CANCELLED
- MATCH_ABANDONED
- ROUND_STARTED
- ROUND_ENDED
- ROUND_SKIPPED
- PARTICIPANT_JOINED
- PARTICIPANT_DISCONNECTED
- PARTICIPANT_RECONNECTED
- RESULT_RECORDED
- TIMER_EXPIRED

### 9.3 OutboxService

يضيف الأحداث إلى Outbox ضمن معاملة التغيير الأساسية.

يمنع إعادة استخدام eventId مع محتوى مختلف، ويستخدم claims لمعالجة الأحداث، ويدعم إعادة المحاولة بسياسة Exponential Backoff.

القيم الافتراضية المعروفة:

- maxAttempts: 5
- initialDelayMs: 1000
- maxDelayMs: 60000
- backoffMultiplier: 2

### 9.4 EventProcessingService

يحتفظ بحالة معالجة كل eventId وhandlerKey.

يدعم:

- CLAIMED
- ALREADY_PROCESSED
- BUSY
- EXHAUSTED

ويمنع معالجين من امتلاك نفس claim في الوقت نفسه.

### 9.5 EventHandlerRegistry

يُسجل المعالجات حسب handlerKey وأنواع الأحداث.

القواعد:

- handlerKey غير فارغ وفريد.
- يجب أن يعلن المعالج أنواع أحداث.
- لا يسمح بتكرار النوع داخل المعالج أو بتسجيل النوع غير المدعوم.
- يمكن وجود أكثر من handler لنوع الحدث نفسه.

### 9.6 قواعد كتابة Event Handler جديد

كل handler يجب أن:

1. يملك handlerKey ثابتًا وفريدًا عبر الإصدارات المنشورة.
2. يعلن eventTypes بوضوح.
3. يكون Idempotent لأن التوزيع at-least-once.
4. يتحقق من صحة الحدث.
5. يتحقق من ملكية claim.
6. يشارك تغييرات الحالة وتأكيد معالجة الحدث في المعاملة نفسها عند الحاجة.
7. يتعامل مع الأحداث القديمة أو المتكررة بصورة آمنة.

---

## 10. عقد GameModule بالتفصيل

المصدر:
`apps/api/src/games/engine/contracts/game-module.contract.ts`

### 10.1 GameModuleManifest

يعرّف اللعبة وإصدارها:

| الخاصية | الوظيفة |
|---|---|
| key | المفتاح الثابت للعبة |
| name | اسم اللعبة |
| version | إصدار تنفيذ اللعبة |
| configVersion | إصدار بنية الإعدادات |
| minPlayers | الحد الأدنى للمشاركين |
| maxPlayers | الحد الأعلى للمشاركين |
| reconnectGracePeriodMs | مهلة إعادة الاتصال الاختيارية |
| reconnectExpiryPolicy | سياسة انتهاء مهلة الاتصال |
| supportedTimers | أنواع المؤقتات المدعومة |
| supportsRecovery | إعلان دعم الاستعادة |

القيمة الافتراضية المذكورة في العقد لمهلة إعادة الاتصال هي 60 ثانية عند عدم تحديدها، مع تحقق المحرك من صلاحية القيمة.

### 10.2 GameModuleContext

يحتوي على:

- match: بيانات المباراة والإعدادات والحالة.
- participants: المشاركون وحالاتهم ونتائجهم.
- rounds: الجولات وحالاتها.
- gameState: الحالة الخاصة باللعبة.

يستخدم DeepReadonly لحماية السياق من التعديل المباشر والعميق.

لا تحتفظ اللعبة بمراجع قابلة للتعديل إلى بيانات المحرك ولا تحاول تغيير السياق.

### 10.3 دوال GameModule المطلوبة

| الدالة | متى يستدعيها المحرك؟ | المطلوب منها |
|---|---|---|
| manifest | التسجيل | تعريف اللعبة وإصدارها |
| validateConfig(settings) | إنشاء المباراة | التحقق من الإعدادات |
| validateStart(context) | بدء المباراة | التأكد من صلاحية البدء وفق قواعد اللعبة |
| createInitialState(context) | بدء المباراة | إنشاء الحالة الأولية |
| validateRoundStart(context, roundNumber) | بدء الجولة | التحقق من إمكانية بدء الجولة |
| createRoundInitialState(context, roundNumber) | بدء الجولة | إنشاء حالة الجولة |
| validateRoundCompletion(context, roundId) | إكمال الجولة | التحقق من شروط الإكمال |
| completeRound(context, roundId) | إكمال الجولة | اقتراح gameState وroundResult |
| validateRoundSkip(context, roundId) | تخطي الجولة | التحقق من السماح بالتخطي |
| handleRoundSkip(context, roundId) | تخطي الجولة | اقتراح gameState بعد التخطي |
| onParticipantDisconnected(context, participantId) | انقطاع اللاعب | تحديث حالة اللعبة الخاصة |
| onParticipantReconnected(context, participantId) | عودة اللاعب | تحديث حالة اللعبة الخاصة |
| onParticipantForfeited(context, participantId) | انتهاء مهلة الانقطاع بسياسة FORFEIT | اقتراح تحديث حالة اللعبة والنتائج الاختيارية |
| handleTimerExpiry(context, event) | انتهاء مؤقت غير مخصص لمسار reconnect | التعامل مع أثر المؤقت على اللعبة |
| getFinalResults(context) | إكمال المباراة | اقتراح النتائج النهائية |
| restoreState(context, savedState) | عقد الاستعادة | اقتراح نتيجة استعادة الحالة |

### 10.4 أشكال المقترحات

**GameModuleStateUpdate**

- gameState
- roundResult اختياري

**GameModuleRoundStartProposal**

- gameState
- durationMs اختياري
- metadata اختياري

**GameModuleRoundCompletionProposal**

- gameState
- roundResult

**GameModuleRoundSkipProposal**

- gameState
- metadata اختياري

**GameModuleForfeitUpdate**

- gameState
- roundResult اختياري
- finalResults اختياري

**GameModuleRecoveryResult**

- canResume
- gameState اختياري
- reason اختياري

### 10.5 قواعد GameModule

يجب على كل لعبة:

- تطبيق كل الدوال المطلوبة في العقد.
- إبقاء قواعد اللعبة الخاصة داخل وحدتها.
- التحقق من المدخلات قبل اقتراح التغييرات.
- إعادة gameState صالح ومتوافق مع JSON عند تحديث الحالة.
- عدم تعديل GameModuleContext.
- عدم تنفيذ عمليات DB أو Prisma.
- عدم إدارة المعاملات.
- عدم إدارة ProcessedCommand أو Outbox.
- عدم إنشاء انتقالات Match أو Round مباشرة.
- عدم حفظ النتائج النهائية مباشرة.
- عدم افتراض أن اقتراحها مقبول قبل تحقق المحرك منه.

### 10.6 حدود Recovery الحالية

العقد يحتوي `supportsRecovery` و`restoreState`، لكن مراجعة مصدر API لم تجد استدعاءً تنفيذيًا لهما.

بالتالي:

- وجود الدالتين في العقد لا يعني أن المحرك ينفذ استعادة اللعبة حاليًا.
- لا تعتمد لعبة جديدة على هذا المسار كميزة متاحة.
- لا تعلن أن Recovery مدعوم تشغيليًا حتى يُنفذ مسار الاستعادة وتُضاف اختبارات له.
- يجب التعامل مع هذا الجزء باعتباره عقدًا مستقبليًا غير موصول حاليًا.

---

## 11. إضافة لعبة جديدة خطوة بخطوة

هذا القسم هو الإجراء المرجعي عند تطوير لعبة فعلية.

### الخطوة 1: تحديد هوية اللعبة

اختر:

- key ثابتًا وفريدًا.
- name واضحًا.
- version مستقلًا.
- configVersion مناسبًا لبنية الإعدادات.

لا تغيّر معنى إصدار منشور دون إصدار جديد مناسب.

### الخطوة 2: تصميم إعدادات اللعبة

حدد شكل settings بوضوح، ثم نفذ `validateConfig(settings)`.

يجب رفض الإعدادات غير الصالحة بدلًا من الاعتماد على واجهة المستخدم وحدها.

تذكر أن إعدادات المباراة تحفظ في snapshot، حتى تبقى المباراة مرتبطة بإعداداتها وإصدارها الأصلي.

### الخطوة 3: تحديد Manifest

حدد:

- minPlayers وmaxPlayers.
- supportedTimers.
- reconnectGracePeriodMs عند الحاجة.
- reconnectExpiryPolicy.
- supportsRecovery دون اعتبارها مفعلة فعليًا في المحرك الحالي.

يجب أن تتوافق الحدود مع حدود الغرفة التي تدعم حاليًا 2 إلى 12 مشاركًا.

### الخطوة 4: تصميم gameState

صمم حالة اللعبة بحيث:

- تمثل كل المعلومات اللازمة لاستمرار المباراة.
- تكون قابلة للتسلسل إلى JSON.
- لا تحتوي مراجع إلى كائنات Prisma أو خدمات NestJS.
- يمكن تمريرها بأمان بين استدعاءات GameModule.
- تكون واضحة الإصدار إذا تغير شكلها بين إصدارات اللعبة.

لا تضع قواعد اللعبة في shared engine types لمجرد أن أكثر من لعبة قد تستخدم شكلًا متشابهًا.

### الخطوة 5: تنفيذ GameModule

نفذ كل دوال العقد.

رتب منطقك داخليًا إلى أجزاء مفهومة، مثل:

- config validation
- match validation
- initial state
- round lifecycle
- participant lifecycle
- timer behavior
- result calculation

هذه تقسيمات داخل اللعبة، وليست خدمات محرك جديدة تلقائيًا.

### الخطوة 6: تسجيل اللعبة

التسجيل الحالي ثابت عبر NestJS Dependency Injection.

في:
`apps/api/src/games/games.module.ts`

يوجد مزود:

`GAME_MODULES`

وحاليًا قيمته مصفوفة فارغة.

عند إضافة اللعبة، يجب إدراج نسخة GameModule في مصفوفة المزود بالطريقة المتوافقة مع بنية NestJS الموجودة.

GameModuleRegistry يقوم بفهرسة الوحدات حسب:

`gameKey -> version -> GameModule`

ويمنع:

- key فارغًا.
- version فارغًا.
- تكرار key مع version نفسه.

لا توجد حاليًا آلية تسجيل ديناميكي تلقائي أو اكتشاف ملفات ألعاب.

### الخطوة 7: إضافة بيانات اللعبة وإصدارها

يجب أن يكون سجل Game موجودًا ومفعّلًا في قاعدة البيانات، وأن يكون له GameVersion منشور ومحدد كالإصدار الحالي وفق آلية إدارة الألعاب.

يجب أن تتطابق:

- Game.key مع manifest.key.
- GameVersion.version مع manifest.version.
- GameVersion.configVersion مع manifest.configVersion.

وجود اللعبة في DB وحده لا يجعلها متاحة.

### الخطوة 8: التحقق من ظهور اللعبة

`GamesService.getAvailableGames()` يعرض الألعاب المفعلة ذات الإصدار المنشور والمتوافق مع إصدار GameModule المسجل.

المسار العام:
`GET /games`

لا تعتبر ظهور سجل DB دليلًا على أن اللعبة قابلة للتشغيل.

### الخطوة 9: اختبار دورة المباراة

اكتب اختبارات تثبت على الأقل:

1. قبول إعدادات صحيحة ورفض إعدادات غير صحيحة.
2. قبول ورفض عدد المشاركين حسب Manifest.
3. إنشاء المباراة بالإصدار الصحيح.
4. رفض اختلاف إصدار الوحدة أو configVersion.
5. بدء المباراة وإنشاء الحالة الأولية.
6. بدء الجولة التالية بالترقيم الصحيح.
7. منع بدء جولة ثانية قبل انتهاء الحالية.
8. إكمال الجولة وحفظ نتائجها.
9. تخطي الجولة وفق قواعد اللعبة.
10. إكمال المباراة والتحقق من النتائج النهائية.
11. التعامل مع انقطاع اللاعب وعودته.
12. التعامل مع انتهاء المؤقتات المدعومة.
13. التحقق من Idempotency للأوامر.
14. التحقق من عدم تنفيذ الحدث المكرر أكثر من مرة.
15. اختبار الحالات المتزامنة والفشل وإعادة المحاولة.

### الخطوة 10: اختبار التكامل

اختبر اللعبة مع المحرك الحقيقي وخدماته، وليس فقط بدوال وهمية.

يجب التحقق من:

- البيانات المحفوظة في DB.
- ترتيب انتقالات الحالات.
- نتائج المشاركين.
- المؤقتات وأحداثها.
- Outbox وProcessedEvent.
- السلوك عند إعادة الطلب.
- السلوك عند فشل المعاملة.
- توافق واجهة اللعبة مع النتائج التي يحفظها المحرك.

### الخطوة 11: مراجعة الإصدار والنشر

قبل نشر إصدار اللعبة:

- تأكد من تطابق Manifest مع بيانات GameVersion.
- تأكد من اكتمال الاختبارات.
- راجع توافق الإعدادات القديمة إن كان الإصدار يحتاج ترحيلًا أو تحويلًا.
- تأكد من أن مباريات الإصدار القديم لا تتأثر بتغيير الإصدار الحالي.
- لا تحذف إصدارًا ما زالت هناك مباريات تعتمد عليه.

---

## 12. الاختبارات والحدود المعروفة

### 12.1 نتائج التحقق السابقة للمحرك

عند إغلاق مرحلة Game Engine:

- Regression: 122/122 اختبار ناجح.
- Unit: 60/60.
- CJS Integration: 62/62.
- TypeScript test build ناجح.
- API build ناجح.

هذا يثبت نجاح مجموعة التحقق التي أُغلقت، ولا يعني أن كل خدمة وكل سيناريو محتمل له اختبار مستقل.

### 12.2 تغطية معروفة

تشمل الاختبارات التي تمت مراجعتها:

- Command Hash canonicalization.
- ProcessedCommand mismatch وrecovery وfailure retry وconcurrency.
- EventProcessing claims وexpired lease recovery وexhaustion.
- Outbox enqueue وclaim وretry وdispatcher.
- Match creation والتحقق من الإصدار والإعدادات والمشاركين.
- Round lifecycle: البدء والإكمال والتخطي.
- Round result validation والتخزين والتزامن.
- Participant disconnect/reconnect وإنشاء RECONNECT_TIMER.
- TimerExpiredEventHandler لإكمال الجولة المنتهية مرة واحدة.

### 12.3 حدود التغطية التي يجب عدم إخفائها

| المجال | ما ثبت من الاختبارات التي تمت مراجعتها |
|---|---|
| TimerSchedulerService | لم نجد اختبارًا مباشرًا للمجدول |
| TimerExpiredEventHandler | يوجد اختبار تكامل لإكمال جولة منتهية مرة واحدة |
| TimerService | يستخدم في اختبارات دورة الجولة، لكن لم نجد تغطية مباشرة مستقلة لكل عملياته |
| CompleteMatchService | لم نجد اختبارًا مباشرًا له أو لـgetFinalResults |
| CancelMatchService | لم نجد اختبارًا مباشرًا |
| AbandonMatchService | لم نجد اختبارًا مباشرًا |
| سياسات انتهاء RECONNECT_TIMER | لم نجد اختبارًا مباشرًا لـCONTINUE وFORFEIT وCANCEL_MATCH |
| GamesService.getAvailableGames | لم نجد اختبارًا مخصصًا |
| GameModuleRegistry | لم نجد اختبارًا مباشرًا للتسجيل والتكرار |
| Recovery | العقد موجود، لكن الاستدعاء التنفيذي غير موجود |
| الألعاب الفعلية | لا توجد GameModule فعلية مسجلة أو مطبقة حتى تاريخ الدليل |

هذه فجوات في التغطية أو التنفيذ وليست ادعاءً بأن السلوك غير موجود في الكود. يجب الحفاظ على الفرق بين ما يفعله التنفيذ وما أثبتته الاختبارات.

### 12.4 ملاحظات معمارية ملزمة

1. لا تسمح للعبة بالوصول المباشر إلى قاعدة البيانات.
2. لا تسمح للعبة بتعديل سياق المحرك.
3. لا تجعل اللعبة تدير Match lifecycle.
4. لا تنفذ Idempotency خاصة باللعبة بدلًا من نظام المحرك.
5. لا تنشر أحداث المباراة خارج Outbox.
6. لا تجعل اللعبة تحفظ النتائج مباشرة.
7. لا تخلط GameRound مع MatchRound.
8. لا تعتمد على إصدار اللعبة الحالي لمباراة بدأت بإصدار أقدم.
9. لا تعتبر supportsRecovery دليلًا على وجود Recovery تشغيلي.
10. لا تضف خدمة مشتركة للمحرك قبل التأكد أن الوظيفة مشتركة فعلًا وليست قاعدة خاصة بلعبة واحدة.

---

## ملحق A — الملفات المرجعية

### العقود

`apps/api/src/games/engine/contracts/`

- command.types.ts
- engine.types.ts
- game-module.contract.ts
- match.types.ts
- participant.types.ts
- processed-command.types.ts
- result.types.ts
- round.types.ts
- timer.types.ts

### الأحداث

`apps/api/src/games/engine/events/`

- event-handler.registry.ts
- event-handler.types.ts
- event-processing.types.ts
- event.types.ts
- index.ts
- outbox.types.ts
- timer-expired-event.handler.ts

### التسجيل والسياق

- `apps/api/src/games/engine/game-module.registry.ts`
- `apps/api/src/games/engine/game-module-context.factory.ts`
- `apps/api/src/games/games.module.ts`
- `apps/api/src/games/games.service.ts`
- `apps/api/src/games/games.controller.ts`

### اختبارات التحقق

`apps/api/test/verification/`

تشمل اختبارات Unit وIntegration للأوامر والأحداث وOutbox ودورة الجولات والنتائج واتصال المشاركين.

---

## ملحق B — قائمة تحقق مختصرة لإضافة لعبة

- [ ] تحديد game key وversion وconfigVersion.
- [ ] تحديد Manifest وحدود المشاركين.
- [ ] تصميم settings وgameState.
- [ ] تنفيذ جميع دوال GameModule.
- [ ] الالتزام بقراءة السياق فقط.
- [ ] تسجيل الوحدة في GAME_MODULES.
- [ ] إضافة Game وGameVersion المنشورين والمتطابقين.
- [ ] التحقق من ظهور اللعبة في GET /games.
- [ ] اختبار دورة المباراة والجولات والنتائج.
- [ ] اختبار المؤقتات وسياسات الاتصال المدعومة.
- [ ] اختبار التزامن وIdempotency وOutbox.
- [ ] اختبار التكامل مع DB والمحرك.
- [ ] مراجعة توافق الإصدارات القديمة.
- [ ] مراجعة الكود والاختبارات قبل النشر.

---

**نهاية الدليل**

هذا المستند مرجع للمحرك وفق التنفيذ الذي تمت مراجعته، ويجب تحديثه عند تغيير العقود أو الخدمات أو آلية التسجيل أو الاختبارات.
