import { Schema, model, type InferSchemaType } from 'mongoose';

export const RULE_FIELDS = ['url', 'domain', 'title', 'type', 'category', 'tag', 'content'] as const;
export const RULE_OPERATORS = ['contains', 'equals', 'startsWith', 'endsWith', 'matches'] as const;
export const RULE_ACTIONS = ['addTag', 'moveToCollection', 'favourite', 'archive'] as const;

const ruleSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    enabled: { type: Boolean, default: true },
    priority: { type: Number, default: 0 },
    match: { type: String, enum: ['all', 'any'], default: 'all' },
    conditions: [
      {
        _id: false,
        field: { type: String, enum: RULE_FIELDS, required: true },
        operator: { type: String, enum: RULE_OPERATORS, required: true },
        value: { type: String, required: true, maxlength: 200 },
      },
    ],
    actions: [
      {
        _id: false,
        type: { type: String, enum: RULE_ACTIONS, required: true },
        value: { type: String, maxlength: 100 },
      },
    ],
    timesApplied: { type: Number, default: 0 },
    lastAppliedAt: Date,
  },
  { timestamps: true },
);

ruleSchema.index({ userId: 1, enabled: 1, priority: -1 });

export type Rule = InferSchemaType<typeof ruleSchema>;
export const RuleModel = model('Rule', ruleSchema);
