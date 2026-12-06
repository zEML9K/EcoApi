// Валідація тіла запиту: 422 зі списком полів, що не пройшли перевірку
export const validate = (schema) => (req, res, next) => {
    const r = schema.safeParse(req.body ?? {});
    if (!r.success) {
        return res.status(422).json({
            success: false,
            error: 'Помилка валідації',
            fields: r.error.issues.map((i) => ({ field: i.path.join('.') || '(body)', message: i.message }))
        });
    }
    req.body = r.data;
    next();
};
