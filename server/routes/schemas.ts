import { Type } from "@fastify/type-provider-typebox";

export const ID_PARAM = Type.Object({ id: Type.String({ minLength: 1 }) });
export const USER_ID_PARAM = Type.Object({ userId: Type.String({ minLength: 1 }) });
export const SERIES_OCCURRENCE_PARAMS = Type.Object({
  seriesId: Type.String({ minLength: 1 }),
  originalDate: Type.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
});

export const ThemeBody = Type.Object({
  theme: Type.Union([Type.Literal("light"), Type.Literal("dark")]),
});
export const CurrencyBody = Type.Object({
  currency: Type.Union([
    Type.Literal("RUB"),
    Type.Literal("USD"),
    Type.Literal("EUR"),
    Type.Literal("GBP"),
    Type.Literal("KZT"),
    Type.Literal("BYN"),
  ]),
});
export const TimezoneBody = Type.Object({
  timezone: Type.String({ minLength: 1, maxLength: 80 }),
});
export const DefaultRateBody = Type.Object({
  defaultRateCents: Type.Number(),
});

export const StudentColorSchema = Type.Union([
  Type.Literal("blue"),
  Type.Literal("emerald"),
  Type.Literal("amber"),
  Type.Literal("violet"),
  Type.Literal("rose"),
  Type.Literal("teal"),
  Type.Literal("slate"),
]);

export const CreateStudentBody = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 80 }),
  contact: Type.Optional(Type.String({ maxLength: 120 })),
  notes: Type.Optional(Type.String({ maxLength: 2000 })),
  color: Type.Optional(StudentColorSchema),
  defaultRateCents: Type.Optional(Type.Number()),
  initialBalanceCents: Type.Optional(Type.Number()),
});

export const UpdateStudentBody = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 80 })),
  contact: Type.Optional(Type.String({ maxLength: 120 })),
  notes: Type.Optional(Type.String({ maxLength: 2000 })),
  color: Type.Optional(StudentColorSchema),
  defaultRateCents: Type.Optional(Type.Number()),
  archived: Type.Optional(Type.Boolean()),
});

export const TopUpBody = Type.Object({
  amountCents: Type.Number(),
  note: Type.Optional(Type.String({ maxLength: 200 })),
});

export const AdjustBalanceBody = Type.Object({
  deltaCents: Type.Number(),
  note: Type.Optional(Type.String({ maxLength: 200 })),
});

export const RecurrenceKindSchema = Type.Union([
  Type.Literal("none"),
  Type.Literal("daily"),
  Type.Literal("weekly"),
  Type.Literal("biweekly"),
  Type.Literal("monthly"),
]);

export const EditScopeSchema = Type.Union([
  Type.Literal("single"),
  Type.Literal("following"),
  Type.Literal("all"),
]);

export const LessonStatusSchema = Type.Union([
  Type.Literal("scheduled"),
  Type.Literal("completed"),
  Type.Literal("cancelled"),
]);

export const CreateLessonBody = Type.Object({
  studentId: Type.String({ minLength: 1 }),
  title: Type.Optional(Type.String({ maxLength: 120 })),
  startAt: Type.Number(),
  durationMin: Type.Number(),
  priceCents: Type.Number(),
  timezone: Type.String({ minLength: 1, maxLength: 80 }),
  recurrenceKind: Type.Optional(RecurrenceKindSchema),
  recurrenceWeekdays: Type.Optional(Type.Array(Type.Number())),
  recurrenceUntil: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
  recurrenceCount: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
  notes: Type.Optional(Type.String({ maxLength: 2000 })),
});

export const UpdateLessonBody = Type.Object({
  scope: Type.Optional(EditScopeSchema),
  title: Type.Optional(Type.String({ maxLength: 120 })),
  startAt: Type.Optional(Type.Number()),
  durationMin: Type.Optional(Type.Number()),
  priceCents: Type.Optional(Type.Number()),
  timezone: Type.Optional(Type.String({ minLength: 1, maxLength: 80 })),
  recurrenceKind: Type.Optional(RecurrenceKindSchema),
  recurrenceWeekdays: Type.Optional(Type.Array(Type.Number())),
  recurrenceUntil: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
  recurrenceCount: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
  notes: Type.Optional(Type.String({ maxLength: 2000 })),
  status: Type.Optional(LessonStatusSchema),
});
