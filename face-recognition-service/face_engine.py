
import cv2
import numpy as np

from insightface.app import FaceAnalysis


class FaceRecognitionEngine:

    def __init__(self):
        print("Loading InsightFace model...")

        self.face_app = FaceAnalysis(
            name="buffalo_l",
            providers=["CPUExecutionProvider"]
        )

        self.face_app.prepare(
            ctx_id=-1,
            det_size=(640, 640)
        )

        print("Face Recognition Model Loaded Successfully.")

    def extract_face_embedding(self, image_bytes):

        try:
            image_array = np.frombuffer(
                image_bytes,
                dtype=np.uint8
            )

            image = cv2.imdecode(
                image_array,
                cv2.IMREAD_COLOR
            )

            if image is None:
                return {
                    "success": False,
                    "message": "Invalid image."
                }

            faces = self.face_app.get(image)

            if len(faces) == 0:
                return {
                    "success": False,
                    "message": "No face detected."
                }

            if len(faces) > 1:
                return {
                    "success": False,
                    "message": "Multiple faces detected. Please capture only one face."
                }

            face = faces[0]

            embedding = face.normed_embedding

            if embedding is None:
                return {
                    "success": False,
                    "message": "Unable to extract face features."
                }

            embedding = embedding.astype(np.float32)

            return {
                "success": True,
                "embedding": embedding.tolist(),
                "message": "Face detected successfully."
            }

        except Exception as error:

            print("Face extraction error:", str(error))

            return {
                "success": False,
                "message": "Face processing failed."
            }


# Initialize engine
face_engine = FaceRecognitionEngine()
