
import os
import hmac

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS

from face_engine import face_engine


# ======================================
# ENVIRONMENT CONFIGURATION
# ======================================

load_dotenv()

app = Flask(__name__)

app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024


# ======================================
# CORS CONFIGURATION
# ======================================

CORS(app, origins=[
    "http://localhost:4200",
    "http://127.0.0.1:4200"
])


# ======================================
# HOME API
# ======================================

@app.route("/", methods=["GET"])
def home():

    return jsonify({
        "success": True,
        "message": "Central Digital Library Face Recognition Service is running."
    })


# ======================================
# HEALTH API
# ======================================

@app.route("/health", methods=["GET"])
def health():

    return jsonify({
        "success": True,
        "service": "face-recognition",
        "status": "healthy"
    })


# ======================================
# INTERNAL FACE EXTRACTION API
# ======================================

@app.route("/internal/extract-embedding", methods=["POST"])
def extract_embedding():

    service_token = os.environ.get("FACE_SERVICE_TOKEN")

    if not service_token:

        return jsonify({
            "success": False,
            "message": "Face service authentication is not configured."
        }), 503

    provided_token = request.headers.get(
        "X-Service-Token", ""
    )

    if not hmac.compare_digest(
        provided_token,
        service_token
    ):

        return jsonify({
            "success": False,
            "message": "Unauthorized service request."
        }), 401

    if "image" not in request.files:

        return jsonify({
            "success": False,
            "message": "Please provide an image."
        }), 400

    image_file = request.files["image"]

    image_bytes = image_file.read()

    if not image_bytes:

        return jsonify({
            "success": False,
            "message": "Image file is empty."
        }), 400

    result = face_engine.extract_face_embedding(
        image_bytes
    )

    if not result["success"]:

        return jsonify({
            "success": False,
            "message": result["message"]
        }), 422

    return jsonify({
        "success": True,
        "embedding": result["embedding"],
        "message": "Face features extracted successfully."
    })


# ======================================
# ERROR HANDLERS
# ======================================

@app.errorhandler(413)
def file_too_large(error):

    return jsonify({
        "success": False,
        "message": "Image size must not exceed 5 MB."
    }), 413


@app.errorhandler(500)
def internal_server_error(error):

    return jsonify({
        "success": False,
        "message": "Internal face recognition service error."
    }), 500


# ======================================
# START SERVER
# ======================================

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5001,
        debug=False
    )
