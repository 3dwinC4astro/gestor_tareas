// Pipeline de CD: toma el código de GitHub, lo prueba, construye la imagen
// y la despliega en el clúster de Kubernetes local (kind).
pipeline {
  agent any

  environment {
    IMAGE      = 'gestor-tareas'
    TAG        = "${env.BUILD_NUMBER}"
    KIND_NAME  = 'devops'
    NAMESPACE  = 'gestor'
    KUBECONFIG = '/var/jenkins_home/.kube/config'
  }

  options {
    timestamps()
    timeout(time: 20, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '15'))
    disableConcurrentBuilds()
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
        sh 'git log -1 --pretty="Commit: %h - %s (%an)"'
      }
    }

    stage('Pruebas') {
      steps {
        // La etapa "test" del Dockerfile corre npm ci + npm test
        sh 'docker build --target test -t ${IMAGE}:test-${TAG} .'
      }
    }

    stage('Build imagen') {
      steps {
        sh 'docker build --target runtime -t ${IMAGE}:${TAG} -t ${IMAGE}:latest .'
      }
    }

    stage('Cargar imagen en kind') {
      steps {
        sh 'kind load docker-image ${IMAGE}:${TAG} --name ${KIND_NAME}'
      }
    }

    stage('Desplegar en Kubernetes') {
      steps {
        sh '''
          kubectl apply -f k8s/namespace.yaml
          sed "s|IMAGE_TAG|${TAG}|g" k8s/deployment.yaml | kubectl apply -f -
          kubectl apply -f k8s/service.yaml
          kubectl apply -f k8s/servicemonitor.yaml
          kubectl apply -f k8s/prometheusrule.yaml
          kubectl -n ${NAMESPACE} rollout status deployment/gestor-tareas --timeout=180s
        '''
      }
    }

    stage('Smoke test') {
      steps {
        sh '''
          for i in 1 2 3 4 5; do
            if curl -fsS http://${KIND_NAME}-control-plane:30080/health; then exit 0; fi
            sleep 5
          done
          exit 1
        '''
        sh 'kubectl -n ${NAMESPACE} get pods -o wide'
      }
    }
  }

  post {
    success {
      echo "Versión ${TAG} desplegada en http://localhost:8088"
    }
    failure {
      echo 'El despliegue falló: se revierte a la versión anterior'
      sh 'kubectl -n ${NAMESPACE} rollout undo deployment/gestor-tareas || true'
    }
    always {
      sh 'docker image rm ${IMAGE}:test-${TAG} || true'
    }
  }
}
