import mongoose from 'mongoose';

const DailyStatSchema = new mongoose.Schema({
    station_id: { type: String, required: true },
    pollutant: { type: String, required: true },
    date: { type: String, required: true },          // YYYY-MM-DD за Europe/Kyiv
    mean: { type: Number, default: null },           // null, якщо повнота < 18/24
    max: { type: Number, default: null },
    max8h: { type: Number, default: null },          // лише CO та O3
    n: { type: Number, required: true },
    complete: { type: Boolean, required: true }
}, { collection: 'daily_stats' });

DailyStatSchema.index({ station_id: 1, pollutant: 1, date: 1 }, { unique: true });

export default mongoose.model('DailyStat', DailyStatSchema);
