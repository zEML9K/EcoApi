import mongoose from 'mongoose';

const AlertSchema = new mongoose.Schema({
    station_id: { type: String, required: true },
    pollutant: { type: String, required: true },
    period: { type: String, enum: ['hour', 'day'], required: true },
    at: { type: Date, required: true },              // година (UTC) або початок доби Kyiv
    value: { type: Number, required: true },
    norm: { type: Number, required: true },
    norm_type: { type: String, enum: ['gdk_mr', 'gdk_sd'], required: true },
    k: { type: Number, required: true },             // кратність K = C / ГДК (> 1)
    norm_source: { type: String },
    created_at: { type: Date, default: Date.now }
}, { collection: 'alerts' });

AlertSchema.index({ station_id: 1, pollutant: 1, period: 1, at: 1, norm_type: 1 }, { unique: true });

export default mongoose.model('Alert', AlertSchema);
