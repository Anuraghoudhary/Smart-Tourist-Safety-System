const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Security middleware with relaxed CSP & Referrer-Policy for Leaflet map tiles & FontAwesome
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://unpkg.com"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://unpkg.com", "https://cdnjs.cloudflare.com"],
            scriptSrcAttr: ["'unsafe-inline'"],
            fontSrc: ["'self'", "https://cdnjs.cloudflare.com"],
            imgSrc: ["'self'", "data:", "https:", "https://*.basemaps.cartocdn.com", "https://*.tile.openstreetmap.org", "https://server.arcgisonline.com", "https://unpkg.com"],
            connectSrc: ["'self'", "https:", "http://localhost:*", "http://127.0.0.1:*"],
            upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
        },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
}));

// CORS configuration
app.use(cors({
    origin: process.env.NODE_ENV === 'production' && process.env.ALLOWED_ORIGINS
        ? process.env.ALLOWED_ORIGINS.split(',')
        : true,
    credentials: true
}));

// Rate limiting (API routes only so static assets never trigger 429)
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 500, // limit each IP to 500 API requests per windowMs
    message: 'Too many requests from this IP, please try again later.'
});
app.use('/api', limiter);

// Logging
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve static files
app.use(express.static(path.join(__dirname), {
    maxAge: process.env.NODE_ENV === 'production' ? '1d' : '0',
    etag: true
}));

// API Routes - Health check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        message: 'Smart Tourist Safety System Web App & API Gateway is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development',
        version: '1.0.0'
    });
});

// Mount full API Gateway routes from backend
app.use('/api/users', require('./backend/api-gateway/routes/users'));
app.use('/api/locations', require('./backend/api-gateway/routes/locations'));
app.use('/api/incidents', require('./backend/api-gateway/routes/incidents'));
app.use('/api/notifications', require('./backend/api-gateway/routes/notifications'));
app.use('/api/blockchain', require('./backend/api-gateway/routes/blockchain'));
app.use('/api/ai', require('./backend/api-gateway/routes/ai'));

// Main page route
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Catch-all handler for SPA routing (Express 5 compatible)
app.use((req, res, next) => {
    // If the request is for an API endpoint, return 404 JSON
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({
            error: 'API endpoint not found',
            path: req.path
        });
    }
    // Otherwise, serve index.html for GET requests
    if (req.method === 'GET') {
        return res.sendFile(path.join(__dirname, 'index.html'));
    }
    next();
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Error:', err.stack);
    res.status(500).json({
        error: 'Internal Server Error',
        message: process.env.NODE_ENV === 'production' ? 'Something went wrong!' : err.message
    });
});

// Start server (only if not in serverless environment)
if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`🌐 Smart Tourist Safety System running on:`);
        console.log(`   Local:   http://localhost:${PORT}`);
        console.log(`   Health:  http://localhost:${PORT}/api/health`);
        console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`\n🔗 Open your browser and visit http://localhost:${PORT}`);
    });
}

module.exports = app;
