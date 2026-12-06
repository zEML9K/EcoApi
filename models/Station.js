import mongoose from 'mongoose';

const StationSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    city: {
        type: String,
        required: true,
        maxlength: 50
    },
    latitude: {
        type: Number,
        required: true,
        min: -90,
        max: 90
    },
    longitude: {
        type: Number,
        required: true,
        min: -180,
        max: 180
    },
    code: {
        type: String,
        trim: true,
        unique: true,
        sparse: true
    },
    population: {
        type: Number,
        min: 0
    },
    settlement_type: {
        type: String,
        enum: ['village', 'town', 'city', 'large_city']
    },
    active: {
        type: Boolean,
        default: true
    },
    created_at: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.model('Station', StationSchema);