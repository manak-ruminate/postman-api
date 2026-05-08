require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

// Database connection setup
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
});

db.connect((err) => {
  if (err) {
    console.error('Error connecting to the database:', err.stack);
    return;
  }
  console.log('Connected to the MySQL database successfully!');
});

// Enable CORS so the React frontend can make requests to this API
app.use(cors());

// Middleware to parse JSON request bodies
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ message: 'Welcome to the Node API! The setup is ready.' });
});

// Login Endpoint
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  // Query the database to find the user
  // Note: Parameterized queries (?) are used to prevent SQL injection attacks.
  const query = 'SELECT * FROM users WHERE email = ? AND password = ?';
  
  db.query(query, [email, password], (err, results) => {
    if (err) {
      console.error('Database query error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }

    if (results.length > 0) {
      const user = results[0];
      delete user.password; // Do not send the password back to the client
      
      // Generate JWT token
      const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, {
        expiresIn: '24h' // Token expires in 24 hours
      });

      res.json({ success: true, message: 'Login successful', user, token });
    } else {
      res.status(401).json({ error: 'Invalid email or password' });
    }
  });
});

// Admin Login Endpoint
app.post('/api/admin-login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  // Check the database for an admin user first
  const query = 'SELECT * FROM users WHERE email = ? AND password = ? AND role = "admin"';
  
  db.query(query, [email, password], (err, results) => {
    if (err) {
      console.error('Database query error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }

    if (results.length > 0) {
      const user = results[0];
      delete user.password;
      
      const token = jwt.sign({ id: user.id, email: user.email, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '24h' });
      res.json({ success: true, message: 'Admin login successful', user, token });
    } else {
      // Fallback to the .env master admin account
      const adminEmail = process.env.ADMIN_EMAIL || 'admin@pulse.io';
      const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

      if (email === adminEmail && password === adminPassword) {
        const token = jwt.sign({ email: adminEmail, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '24h' });
        const user = {
          id: 'admin-root',
          name: 'Admin',
          email: adminEmail,
          role: 'admin',
          avatar: 'AD',
          color: '#f59e0b'
        };

        res.json({ success: true, message: 'Admin login successful', user, token });
      } else {
        res.status(401).json({ error: 'Invalid admin credentials' });
      }
    }
  });
});

// Get All Users Endpoint (For Admin Dashboard)
app.get('/api/users', (req, res) => {
  const query = 'SELECT id, name, email FROM users';
  db.query(query, (err, results) => {
    if (err) {
      console.error('Database query error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.json({ success: true, users: results });
  });
});

// Get All Projects Endpoint
app.get('/api/projects', (req, res) => {
  const query = 'SELECT * FROM projects';
  db.query(query, (err, results) => {
    if (err) {
      console.error('Database query error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    
    // Parse JSON columns back into arrays for the frontend
    const projects = results.map(p => ({
      ...p,
      assignedUsers: typeof p.assignedUsers === 'string' ? JSON.parse(p.assignedUsers) : (p.assignedUsers || []),
      apis: typeof p.apis === 'string' ? JSON.parse(p.apis) : (p.apis || [])
    }));
    res.json({ success: true, projects });
  });
});

// Create Project Endpoint
app.post('/api/projects', (req, res) => {
  const { name, description, icon, color } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Project name is required' });
  }

  const assignedUsersStr = JSON.stringify([]);
  const apisStr = JSON.stringify([]);

  const insertQuery = 'INSERT INTO projects (name, description, icon, color, assignedUsers, apis) VALUES (?, ?, ?, ?, ?, ?)';
  db.query(insertQuery, [name, description || '', icon || '📁', color || '#22c55e', assignedUsersStr, apisStr], (err, result) => {
    if (err) {
      console.error('Database insert error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.status(201).json({ success: true, message: 'Project created successfully', project: { id: result.insertId.toString(), name, description, icon, color, assignedUsers: [], apis: [] } });
  });
});

// Update Project Endpoint
app.put('/api/projects/:id', (req, res) => {
  const projectId = req.params.id;
  const { name, description, icon, color, assignedUsers, apis } = req.body;

  const updateQuery = 'UPDATE projects SET name = ?, description = ?, icon = ?, color = ?, assignedUsers = ?, apis = ? WHERE id = ?';
  const assignedUsersStr = JSON.stringify(assignedUsers || []);
  const apisStr = JSON.stringify(apis || []);

  db.query(updateQuery, [name, description || '', icon || '📁', color || '#22c55e', assignedUsersStr, apisStr, projectId], (err) => {
    if (err) {
      console.error('Database update error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.json({ success: true, message: 'Project updated successfully' });
  });
});

// Delete Project Endpoint
app.delete('/api/projects/:id', (req, res) => {
  const projectId = req.params.id;
  const deleteQuery = 'DELETE FROM projects WHERE id = ?';
  
  db.query(deleteQuery, [projectId], (err) => {
    if (err) return res.status(500).json({ error: 'Internal server error' });
    res.json({ success: true, message: 'Project deleted successfully' });
  });
});

// Register Endpoint
app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }

  // Check if the email is already in use
  const checkQuery = 'SELECT * FROM users WHERE email = ?';
  
  db.query(checkQuery, [email], (err, results) => {
    if (err) {
      console.error('Database query error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }

    if (results.length > 0) {
      return res.status(409).json({ error: 'Email already exists' });
    }

    // Insert the new user into the database
    const insertQuery = 'INSERT INTO users (name, email, password) VALUES (?, ?, ?)';
    db.query(insertQuery, [name, email, password], (insertErr, insertResult) => {
      if (insertErr) {
        console.error('Database insert error:', insertErr);
        return res.status(500).json({ error: 'Internal server error' });
      }

      res.status(201).json({ success: true, message: 'User registered successfully', user: { id: insertResult.insertId, name, email } });
    });
  });
});

// Get Saved Requests Endpoint
app.get('/api/requests', (req, res) => {
  const query = 'SELECT * FROM requests';
  db.query(query, (err, results) => {
    if (err) {
      console.error('Database query error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
    res.json({ success: true, requests: results });
  });
});

// Save Request Endpoint
app.post('/api/requests', (req, res) => {
  const { method, url, headers, body } = req.body;

  if (!method || !url) {
    return res.status(400).json({ error: 'Method and URL are required' });
  }

  // Convert objects to strings before saving them to the database
  const headersStr = typeof headers === 'object' ? JSON.stringify(headers) : headers;
  const bodyStr = typeof body === 'object' ? JSON.stringify(body) : body;

  const insertQuery = 'INSERT INTO requests (method, url, headers, body) VALUES (?, ?, ?, ?)';
  db.query(insertQuery, [method, url, headersStr, bodyStr], (err, result) => {
    if (err) {
      console.error('Database insert error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }

    res.status(201).json({ success: true, message: 'Request saved successfully', requestId: result.insertId });
  });
});

// Delete Saved Request Endpoint
app.delete('/api/requests/:id', (req, res) => {
  const requestId = req.params.id;
  const deleteQuery = 'DELETE FROM requests WHERE id = ?';
  
  db.query(deleteQuery, [requestId], (err) => {
    if (err) return res.status(500).json({ error: 'Internal server error' });
    res.json({ success: true, message: 'Request deleted successfully' });
  });
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});