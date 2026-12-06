import mongoose from 'mongoose';

const QUALITY = ['valid', 'suspect', 'invalid'];

const PollutantValueSchema = new mongoose.Schema({
    pollutant: { type: String, enum: ['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO'], required: true },
    value: { type: Number, required: true },       // зберігається "як виміряно" (invalid не видаляються)
    unit: { type: String, enum: ['ug/m3', 'mg/m3', 'ppb'], required: true },
    quality: { type: String, enum: QUALITY, default: 'valid' }
}, { _id: false });

const MeasurementSchema = new mongoose.Schema({
    station_id: { type: String, required: true, index: true },   // Station.code, напр. KYIV-01
    measurement_time: { type: Date, required: true },            // UTC; межі доби — Europe/Kyiv
    pollutants: { type: [PollutantValueSchema], default: [] },
    quality: { type: String, enum: QUALITY, default: 'valid' },  // найгірша якість серед pollutants
    source: { type: String, default: 'generator' }
});

MeasurementSchema.index({ station_id: 1, measurement_time: 1 }, { unique: true });

export default mongoose.model('Measurement', MeasurementSchema);
