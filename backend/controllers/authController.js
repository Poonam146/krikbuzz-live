const pool = require("../db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const signup = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if (![name,email,password].every(v=>typeof v==="string" && v.trim()) || name.length>80 || email.length>254 || Buffer.byteLength(password)>72 || password.length<8) {
      return res.status(400).json({
        error: "Enter name, email and password (8 characters minimum, 72 bytes maximum)",
      });
    }

    const existingUser = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [email],
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        error: "Email already registered",
      });
    }
    const hashedPassword = await bcrypt.hash(password, 12);
    const newUser = await pool.query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, role`,
    [name, email, hashedPassword]
);

const user = newUser.rows[0];
const token = jwt.sign(
    {
        id: user.id,
        role: user.role
    },
    process.env.JWT_SECRET,
    {
        expiresIn: "7d"
    }
);
return res.status(201).json({
    token,
    user
});
  } catch (error) {
    console.error("Signup Error:", error.message);
    console.error("Error Code:", error.code);

    if (error.code === "23505") {
        return res.status(409).json({
            error: "Email already registered"
        });
    }

    return res.status(500).json({
        error: "Internal server error"
    });
}
};

const login = async (req, res) => {
    try {
        const { email, password } = req.body || {};

        if (typeof email!=="string" || typeof password!=="string" || !email || !password || Buffer.byteLength(password)>72) {
            return res.status(400).json({
                error: "Email and password are required"
            });
        }

        const result = await pool.query(
            "SELECT id, name, email, password_hash, role FROM users WHERE email = $1",
            [email]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: "Invalid email or password"
            });
        }

        const user = result.rows[0];

        const isMatch = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!isMatch) {
            return res.status(401).json({
                error: "Invalid email or password"
            });
        }

        const token = jwt.sign(
            { id: user.id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        return res.status(200).json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("Login error:", error.message);

        return res.status(500).json({
            error: "Internal server error"
        });
    }
};
module.exports = { signup, login };

